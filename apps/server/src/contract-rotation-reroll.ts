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
//
// The pocket (daily duty) and the board are two documents, so each attempt
// that pays with a Contract Reroll has a hold, `<board id>#<attempt>`:
//   1. the pocket loses one reroll and gets the hold, in one write;
//   2. the swap marks the attempt "spent" on the board, unless it is void;
//   3. the hold ends (endHold): not spent, it is made void and the reroll
//      goes back, in the write that removes the hold, so it goes back once.
// After a crash the hold is still there, and the next reroll ends it first.

/** Takes one Contract Reroll from the merc's pocket. False with none. */
async function takeRerollItem(
	db: Db,
	steamId: string,
	hold: string,
	now: Date
): Promise<boolean> {
	const taken = await db.collection<StoredDailyDuty>(DAILY_DUTY).updateOne(
		{ _id: steamId, rerolls: { $gt: 0 } },
		{
			$addToSet: { rerollHolds: hold },
			$inc: { rerolls: -1 },
			$set: { updatedAt: now },
		}
	);
	return taken.modifiedCount === 1;
}

/** Ends a hold: gives its reroll back unless the swap spent it. */
async function endHold(
	db: Db,
	steamId: string,
	hold: string,
	now: Date
): Promise<void> {
	const [boardId = "", attempt = ""] = hold.split("#");
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	// Void first, so a swap still on its way cannot use a reroll given back.
	await boards.updateOne(
		{ _id: boardId, [`holds.${attempt}`]: null },
		{ $set: { [`holds.${attempt}`]: "void" } }
	);
	const board = await boards.findOne({ _id: boardId });
	const back = board?.holds?.[attempt] === "spent" ? 0 : 1;
	await db.collection<StoredDailyDuty>(DAILY_DUTY).updateOne(
		{ _id: steamId, rerollHolds: hold },
		{
			$inc: { rerolls: back },
			$pull: { rerollHolds: hold },
			$set: { updatedAt: now },
		}
	);
}

/** Ends the holds that attempts before this one left. */
async function endOldHolds(db: Db, steamId: string, now: Date): Promise<void> {
	const duty = await db
		.collection<StoredDailyDuty>(DAILY_DUTY)
		.findOne({ _id: steamId });
	for (const hold of duty?.rerollHolds ?? []) {
		await endHold(db, steamId, hold, now);
	}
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
	await endOldHolds(db, steamId, now);
	for (let tries = 0; tries < 3; tries++) {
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
		const attempt = crypto.randomUUID();
		const hold = `${stored._id}#${attempt}`;
		if (!(free || (await takeRerollItem(db, steamId, hold, now)))) {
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
				// A sync may have finished and paid it since the board was read.
				[`progress.${contractId}`]: stored.progress?.[contractId] ?? null,
				...(free ? { freeRerollUsed: false } : { [`holds.${attempt}`]: null }),
			},
			{
				$set: {
					board,
					...(free
						? { freeRerollUsed: true }
						: { [`holds.${attempt}`]: "spent" }),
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
		if (!free) {
			// Spent by the swap, or given back when another reroll went first.
			await endHold(db, steamId, hold, now);
		}
		if (swapped.modifiedCount === 1) {
			const answer = await rerollAnswer(db, steamId, nextId, now);
			if (answer) {
				return answer;
			}
			break;
		}
	}
	return { error: `Could not reroll that ${word}. Try again.`, status: 409 };
}
