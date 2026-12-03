import {
	CONTRACT_ROTATION_STAR_ID,
	CONTRACT_ROTATION_STAR_REWARD,
	type ContractRotationEntry,
	type ContractRotationKind,
	rotationCredit,
	rotationPeriodKey,
	rotationResets,
	rotationStatDeltas,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { CONTRACT_PAYOUT_NEWS_MAX } from "./contract-payout-store";
import {
	contractsOf,
	ensureBoard,
	finishedAt,
	progressOf,
	readBoard,
	starDone,
} from "./contract-rotation-board";
import {
	claimRotationPayouts,
	payRotationContract,
	rotationPayoutPeriod,
} from "./contract-rotation-payouts";
import {
	CONTRACT_ROTATION,
	CONTRACT_ROTATION_MARKS,
	type RotationSyncBoard,
	type RotationSyncContract,
	type RotationSyncNews,
	type RotationSyncReport,
	type StoredRotationBoard,
	type StoredRotationMark,
} from "./contract-rotation-types";
import { insertOnce } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";
import { creditMetalEntries, type MetalCredit } from "./metal-store";

// Progress from game server syncs: what each sync's stats grew by since the
// last counted one goes into the merc's open contracts, what that finishes is
// paid, and the sync answer carries the board for the !renown menu.

const KINDS: readonly ContractRotationKind[] = ["daily", "weekly"];

/**
 * Moves this game server's mark for the merc on to this sync. Answers the
 * mark it replaced, or null when this sync counts nothing: the first sync
 * from a game server (it only sets the mark), or a sync that another one
 * with the same or a newer sequence beat to it.
 */
async function moveMark(
	db: Db,
	sync: RotationSyncReport,
	fallback: Readonly<Record<string, unknown>> | null,
	now: Date
): Promise<StoredRotationMark | null> {
	const marks = db.collection<StoredRotationMark>(CONTRACT_ROTATION_MARKS);
	const _id = `${sync.serverId}:${sync.steamId}`;
	const next = {
		map: sync.map,
		missionId: sync.missionId,
		sequence: sync.sequence,
		stats: { ...sync.stats },
		updatedAt: now,
	};
	const known = await marks.findOne({ _id });
	if (!known) {
		const placed = await insertOnce(marks, _id, next);
		if (!placed || !fallback) {
			return null;
		}
		// The game server synced before the rotation started counting: its
		// last report is the mark, but where it was earned is not known.
		return {
			_id,
			map: "",
			missionId: null,
			sequence: sync.sequence - 1,
			stats: { ...fallback },
			updatedAt: now,
		};
	}
	if (typeof known.sequence !== "number" || sync.sequence <= known.sequence) {
		return null;
	}
	const moved = await marks.updateOne(
		{ _id, sequence: known.sequence },
		{ $set: next }
	);
	return moved.modifiedCount === 1 ? known : null;
}

/**
 * Adds what a sync's stats grew by to the merc's open contracts of one
 * period, and pays every contract (and the weekly star) that is finished now.
 * Only the call that sets a contract's finish time pays it.
 */
async function countProgress(
	db: Db,
	steamId: string,
	kind: ContractRotationKind,
	periodKey: string,
	credit: (contract: ContractRotationEntry) => number,
	now: Date
): Promise<void> {
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	let stored = await readBoard(db, steamId, kind, periodKey, now);
	const gains: Record<string, number> = {};
	for (const contract of contractsOf(stored)) {
		if (finishedAt(stored, contract)) {
			continue;
		}
		const amount = credit(contract);
		if (amount > 0) {
			gains[`progress.${contract.id}`] = amount;
		}
	}
	if (Object.keys(gains).length > 0) {
		stored = await ensureBoard(db, steamId, kind, periodKey, now);
		await boards.updateOne(
			{ _id: stored._id },
			{ $inc: gains, $set: { updatedAt: now } }
		);
		stored = (await boards.findOne({ _id: stored._id })) ?? stored;
	}
	const period = rotationPayoutPeriod(kind, periodKey);
	const metal: MetalCredit[] = [];
	for (const contract of contractsOf(stored)) {
		if (
			finishedAt(stored, contract) ||
			whole(stored.progress?.[contract.id]) < contract.goal
		) {
			continue;
		}
		const finished = await boards.updateOne(
			{ _id: stored._id, [`completedAt.${contract.id}`]: null },
			{ $set: { [`completedAt.${contract.id}`]: now, updatedAt: now } }
		);
		if (finished.modifiedCount !== 1) {
			continue;
		}
		metal.push(
			await payRotationContract(
				db,
				steamId,
				{
					contractId: contract.id,
					kind,
					metalScrap: contract.reward.metalScrap,
					period,
					title: contract.title,
					xp: contract.reward.xp,
				},
				now
			)
		);
	}
	if (kind === "weekly") {
		stored = (await boards.findOne({ _id: stored._id })) ?? stored;
		const all = contractsOf(stored);
		if (
			all.length > 0 &&
			!starDone(stored) &&
			all.every((contract) => finishedAt(stored, contract))
		) {
			const earned = await boards.updateOne(
				{ _id: stored._id, starAt: null },
				{ $set: { starAt: now, updatedAt: now } }
			);
			if (earned.modifiedCount === 1) {
				metal.push(
					await payRotationContract(
						db,
						steamId,
						{
							contractId: CONTRACT_ROTATION_STAR_ID,
							kind: "star",
							metalScrap: CONTRACT_ROTATION_STAR_REWARD.metalScrap,
							period,
							title: "Weekly star",
							xp: CONTRACT_ROTATION_STAR_REWARD.xp,
						},
						now
					)
				);
			}
		}
	}
	const due = metal.filter((entry) => entry.scrap > 0);
	if (due.length > 0) {
		await creditMetalEntries(db, steamId, due, now);
	}
}

function syncContract(
	contract: ContractRotationEntry,
	stored: StoredRotationBoard
): RotationSyncContract {
	return {
		description: contract.description,
		done: finishedAt(stored, contract) !== null,
		goal: contract.goal,
		id: contract.id,
		metalScrap: contract.reward.metalScrap,
		progress: progressOf(stored, contract),
		title: contract.title,
		xp: contract.reward.xp,
	};
}

/** The merc's board as a sync answer gives it to the game server. */
async function syncBoard(
	db: Db,
	steamId: string,
	now: Date
): Promise<RotationSyncBoard> {
	const resets = rotationResets(now.getTime());
	const [dailyBoard, weeklyBoard] = await Promise.all([
		readBoard(
			db,
			steamId,
			"daily",
			rotationPeriodKey("daily", now.getTime()),
			now
		),
		readBoard(
			db,
			steamId,
			"weekly",
			rotationPeriodKey("weekly", now.getTime()),
			now
		),
	]);
	return {
		daily: {
			contracts: contractsOf(dailyBoard).map((entry) =>
				syncContract(entry, dailyBoard)
			),
			resetsAt: Math.floor(Date.parse(resets.daily) / 1000),
		},
		weekly: {
			contracts: contractsOf(weeklyBoard).map((entry) =>
				syncContract(entry, weeklyBoard)
			),
			resetsAt: Math.floor(Date.parse(resets.weekly) / 1000),
			star: {
				done: starDone(weeklyBoard),
				metalScrap: CONTRACT_ROTATION_STAR_REWARD.metalScrap,
				xp: CONTRACT_ROTATION_STAR_REWARD.xp,
			},
		},
	};
}

/**
 * The rotation part of a sync: counts what the merc's stats grew by since
 * this game server's last counted sync into today's orders and this week's
 * operations, pays what that finishes, and answers the board for the game
 * server's menu. `fallback` is the stats this game server reported before,
 * used as the mark when the rotation has none yet. `room` is how many
 * payouts the answer still has room for.
 */
export async function countRotationSync(
	db: Db,
	sync: RotationSyncReport,
	fallback: Readonly<Record<string, unknown>> | null,
	room: number,
	now: Date
): Promise<RotationSyncNews> {
	const before = await moveMark(db, sync, fallback, now);
	if (before) {
		const deltas = rotationStatDeltas(before.stats ?? {}, sync.stats);
		if (Object.keys(deltas).length > 0) {
			const sameMap = before.map !== "" && before.map === sync.map;
			// A mission counts when the stretch was all on it: the last sync was
			// on it, or on the same map before the mission had started.
			const sameMission =
				sync.missionId !== null &&
				sameMap &&
				(before.missionId === sync.missionId || before.missionId === null);
			const place = {
				mapId: sameMap ? sync.map : null,
				missionId: sameMission ? sync.missionId : null,
			};
			for (const kind of KINDS) {
				await countProgress(
					db,
					sync.steamId,
					kind,
					rotationPeriodKey(kind, now.getTime()),
					(contract) => rotationCredit(contract, deltas, place),
					now
				);
			}
		}
	}
	const payouts = await claimRotationPayouts(
		db,
		{ serverId: sync.serverId, steamId: sync.steamId },
		Math.min(room, CONTRACT_PAYOUT_NEWS_MAX),
		now
	);
	return { board: await syncBoard(db, sync.steamId, now), payouts };
}
