import {
	type ContractRerollAnswer,
	parseRotationContractId,
	rotationContract,
	rotationPeriodKey,
	rotationRerollId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	contractAnswer,
	ensureBoard,
	finishedAt,
	freeRerollLeft,
	progressOf,
	readBoard,
	rerollItemsHeld,
} from "./contract-rotation-board";
import {
	CONTRACT_ROTATION,
	type RotationRefusal,
	type StoredRotationBoard,
} from "./contract-rotation-types";
import { DAILY_DUTY, type StoredDailyDuty } from "./daily-duty-store";
import { whole } from "./lib/stored-values";

// Rerolls: swapping one open contract of the current period for a new one,
// paid with the day's free reroll or a Contract Reroll from daily duty.

/** Takes one Contract Reroll from the merc's pocket. False with none. */
async function takeRerollItem(
	db: Db,
	steamId: string,
	now: Date
): Promise<boolean> {
	const taken = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.updateOne(
			{ _id: steamId, rerolls: { $gt: 0 } },
			{ $inc: { rerolls: -1 }, $set: { updatedAt: now } }
		);
	return taken.modifiedCount === 1;
}

async function giveBackRerollItem(db: Db, steamId: string, now: Date) {
	await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.updateOne(
			{ _id: steamId },
			{ $inc: { rerolls: 1 }, $set: { updatedAt: now } }
		);
}

async function rerollAnswer(
	db: Db,
	steamId: string,
	contractId: string,
	now: Date
): Promise<ContractRerollAnswer | null> {
	const contract = rotationContract(contractId);
	if (!contract) {
		return null;
	}
	const dayKey = rotationPeriodKey("daily", now.getTime());
	const [daily, items] = await Promise.all([
		readBoard(db, steamId, "daily", dayKey, now),
		rerollItemsHeld(db, steamId),
	]);
	const stored = await readBoard(
		db,
		steamId,
		contract.kind,
		contract.periodKey,
		now
	);
	return {
		contract: contractAnswer(contract, stored),
		rerollsLeft: (freeRerollLeft(daily) ? 1 : 0) + items,
	};
}

/**
 * `POST /api/renown/contracts/reroll`: swaps one open contract of the
 * current period for a new one. The day's free reroll pays for a daily order
 * first, then a Contract Reroll; a weekly operation always takes a Contract
 * Reroll. Each slot can be rerolled once a period. A reroll sent again for
 * a contract already swapped answers the same swap and spends nothing.
 */
export async function rerollRotationContract(
	db: Db,
	steamId: string,
	contractId: string,
	now: Date
): Promise<ContractRerollAnswer | RotationRefusal> {
	const parts = parseRotationContractId(contractId);
	if (!(parts && rotationContract(contractId))) {
		return {
			error: "That is not a daily order or weekly operation.",
			status: 404,
		};
	}
	const { kind } = parts;
	const word = kind === "daily" ? "order" : "operation";
	if (parts.periodKey !== rotationPeriodKey(kind, now.getTime())) {
		return {
			error: `That ${word} has ended. New ones are posted.`,
			status: 409,
		};
	}
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	for (let attempt = 0; attempt < 3; attempt++) {
		const stored = await ensureBoard(db, steamId, kind, parts.periodKey, now);
		const swaps = Array.isArray(stored.swaps) ? stored.swaps : [];
		const slot = stored.board.indexOf(contractId);
		if (slot === -1) {
			const swap = swaps.find((entry) => entry.from === contractId);
			if (swap) {
				// The same reroll again: the same answer, nothing spent.
				const again = await rerollAnswer(db, steamId, swap.to, now);
				if (again) {
					return again;
				}
			}
			return { error: `That ${word} is not on your board.`, status: 404 };
		}
		if (parts.reroll > 0) {
			return {
				error: `That ${word} was rerolled already. Each one can be rerolled once a ${kind === "daily" ? "day" : "week"}.`,
				status: 409,
			};
		}
		const current = rotationContract(contractId);
		if (
			!current ||
			finishedAt(stored, current) ||
			progressOf(stored, current) >= current.goal
		) {
			return { error: `That ${word} is already complete.`, status: 409 };
		}
		const rerolls = whole(stored.rerolls);
		const nextId = rotationRerollId(
			kind,
			parts.periodKey,
			stored.board,
			rerolls + 1
		);
		if (!nextId) {
			return { error: `There is no other ${word} to swap in.`, status: 409 };
		}
		const free = kind === "daily" && freeRerollLeft(stored);
		if (!(free || (await takeRerollItem(db, steamId, now)))) {
			return {
				error:
					kind === "daily"
						? "No rerolls left today. Daily duty star days give Contract Rerolls."
						: "Rerolling an operation takes a Contract Reroll. Daily duty star days give them.",
				status: 409,
			};
		}
		const board = stored.board.map((id, at) => (at === slot ? nextId : id));
		const swapped = await boards.updateOne(
			{
				_id: stored._id,
				rerolls: stored.rerolls ?? 0,
				...(free ? { freeRerollUsed: false } : {}),
			},
			{
				$set: {
					board,
					...(free ? { freeRerollUsed: true } : {}),
					rerolls: rerolls + 1,
					swaps: [
						...swaps,
						{
							at: now,
							from: contractId,
							paid: free ? "free" : "item",
							slot,
							to: nextId,
						},
					],
					updatedAt: now,
				},
			}
		);
		if (swapped.modifiedCount === 1) {
			const answer = await rerollAnswer(db, steamId, nextId, now);
			if (answer) {
				return answer;
			}
			break;
		}
		// Another reroll went first: give the item back and look again.
		if (!free) {
			await giveBackRerollItem(db, steamId, now);
		}
	}
	return { error: `Could not reroll that ${word}. Try again.`, status: 409 };
}
