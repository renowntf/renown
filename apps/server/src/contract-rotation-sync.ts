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

import { type BarCredit, creditBarEntries } from "./bar-store";
import { CONTRACT_PAYOUT_NEWS_MAX } from "./contract-payout-store";
import {
	contractsOf,
	ensureBoard,
	finishedAt,
	progressOf,
	readBoard,
	starDone,
	stillOpen,
} from "./contract-rotation-board";
import {
	claimRotationPayouts,
	payRotationContract,
	type RotationPayoutEntry,
	rotationPayoutPeriod,
} from "./contract-rotation-payouts";
import {
	CONTRACT_ROTATION,
	CONTRACT_ROTATION_MARKS,
	type RotationGrowth,
	type RotationSyncBoard,
	type RotationSyncContract,
	type RotationSyncNews,
	type RotationSyncReport,
	type StoredRotationBoard,
	type StoredRotationMark,
} from "./contract-rotation-types";
import { readTrackedContracts } from "./contract-tracked";
import { insertOnce, type RewardTaker } from "./lib/mongo-once";
import { whole } from "./lib/stored-values";

// Progress from game server syncs: what each sync's stats grew by since the
// last counted one goes into the merc's open contracts, what that finishes is
// paid, and the sync answer carries the board for the !renown menu.

const KINDS: readonly ContractRotationKind[] = ["daily", "weekly"];

/** What a sync's stats grew by since the mark, or null for nothing. */
function growthSince(
	mark: Pick<StoredRotationMark, "map" | "missionId" | "stats">,
	sync: RotationSyncReport,
	now: Date
): RotationGrowth | null {
	const deltas = rotationStatDeltas(mark.stats ?? {}, sync.stats);
	if (Object.keys(deltas).length === 0) {
		return null;
	}
	const sameMap = mark.map !== "" && mark.map === sync.map;
	// A mission counts when the stretch was all on it: the last sync was on
	// it, or on the same map before the mission had started.
	const sameMission =
		sync.missionId !== null &&
		sameMap &&
		(mark.missionId === sync.missionId || mark.missionId === null);
	return {
		at: now,
		deltas,
		mapId: sameMap ? sync.map : null,
		missionId: sameMission ? sync.missionId : null,
		sequence: sync.sequence,
	};
}

/**
 * Moves this game server's mark for the merc on to this sync, and counts what
 * the stats grew by. The mark keeps that growth until it is counted and paid,
 * so what a failure cut short is finished here by the next sync. A sync counts
 * nothing when it is the first from a game server (it only sets the mark), or
 * when one with the same or a newer sequence beat it.
 */
async function countSync(
	db: Db,
	sync: RotationSyncReport,
	fallback: Readonly<Record<string, unknown>> | null,
	now: Date
): Promise<void> {
	const marks = db.collection<StoredRotationMark>(CONTRACT_ROTATION_MARKS);
	const _id = `${sync.serverId}:${sync.steamId}`;
	const known = await marks.findOne({ _id });
	if (known?.pending) {
		await countGrowth(db, sync, known.pending);
	}
	if (
		known &&
		(typeof known.sequence !== "number" || sync.sequence <= known.sequence)
	) {
		return;
	}
	// The game server synced before the rotation started counting: its last
	// report is the mark, but where it was earned is not known.
	const before =
		known ??
		(fallback ? { map: "", missionId: null, stats: { ...fallback } } : null);
	const pending = before && growthSince(before, sync, now);
	const next = {
		map: sync.map,
		missionId: sync.missionId,
		pending,
		sequence: sync.sequence,
		stats: { ...sync.stats },
		updatedAt: now,
	};
	let moved = false;
	if (known) {
		const written = await marks.updateOne(
			{ _id, sequence: known.sequence },
			{ $set: next }
		);
		moved = written.modifiedCount === 1;
	} else {
		moved = await insertOnce(marks, _id, next);
	}
	if (moved && pending) {
		await countGrowth(db, sync, pending);
	}
}

/** Counts and pays one sync's growth, then takes it off the mark. Safe to run
 *  again, and by two syncs at once. */
async function countGrowth(
	db: Db,
	merc: { serverId: string; steamId: string },
	growth: RotationGrowth
): Promise<void> {
	for (const kind of KINDS) {
		await countProgress(db, merc, kind, growth);
	}
	await db
		.collection<StoredRotationMark>(CONTRACT_ROTATION_MARKS)
		.updateOne(
			{ _id: `${merc.serverId}:${merc.steamId}`, sequence: growth.sequence },
			{ $set: { pending: null } }
		);
}

/** Adds a sync's gains to a board, once per game server and sequence. */
async function addGains(
	db: Db,
	board: StoredRotationBoard,
	gains: Readonly<Record<string, number>>,
	serverId: string,
	growth: RotationGrowth
): Promise<StoredRotationBoard> {
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	const { _id } = board;
	const counted = `counted.${serverId}`;
	if (typeof board.counted?.[serverId] !== "number") {
		await boards.updateOne(
			{ _id, [counted]: null },
			{ $set: { [counted]: -1 } }
		);
	}
	await boards.updateOne(
		{ _id, [counted]: { $lt: growth.sequence } },
		{
			$inc: gains,
			$set: { [counted]: growth.sequence, updatedAt: growth.at },
		}
	);
	return (await boards.findOne({ _id })) ?? board;
}

/** Pays finished contracts, XP and bars, each once per key. */
async function payContracts(
	db: Db,
	steamId: string,
	entries: readonly RotationPayoutEntry[],
	now: Date
): Promise<void> {
	const bars: BarCredit[] = [];
	for (const entry of entries) {
		bars.push(await payRotationContract(db, steamId, entry, now));
	}
	const due = bars.filter((entry) => entry.bars > 0);
	if (due.length > 0) {
		await creditBarEntries(db, steamId, due, now);
	}
}

/**
 * Adds what a sync's stats grew by to the merc's open contracts of one
 * period, and pays every contract (and the weekly star) that is finished now.
 * Paid first, marked finished after: a failure in between leaves it open, and
 * paying it again counts once per key.
 */
async function countProgress(
	db: Db,
	merc: { serverId: string; steamId: string },
	kind: ContractRotationKind,
	growth: RotationGrowth
): Promise<void> {
	const { steamId } = merc;
	const now = growth.at;
	const periodKey = rotationPeriodKey(kind, now.getTime());
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	let stored = await readBoard(db, steamId, kind, periodKey, now);
	const gains: Record<string, number> = {};
	for (const contract of contractsOf(stored)) {
		if (finishedAt(stored, contract)) {
			continue;
		}
		const amount = rotationCredit(contract, growth.deltas, growth);
		if (amount > 0) {
			gains[`progress.${contract.id}`] = amount;
		}
	}
	if (Object.keys(gains).length > 0) {
		stored = await ensureBoard(db, steamId, kind, periodKey, now);
		stored = await addGains(db, stored, gains, merc.serverId, growth);
	}
	const board = stored;
	const period = rotationPayoutPeriod(kind, periodKey);
	const done = contractsOf(board).filter(
		(contract) =>
			!finishedAt(board, contract) &&
			whole(board.progress?.[contract.id]) >= contract.goal
	);
	await payContracts(
		db,
		steamId,
		done.map((contract) => ({
			bars: contract.reward.bars,
			contractId: contract.id,
			kind,
			period,
			title: contract.title,
			xp: contract.reward.xp,
		})),
		now
	);
	for (const contract of done) {
		const finished = `completedAt.${contract.id}`;
		await boards.updateOne(
			{ _id: board._id, [finished]: null },
			{ $set: { [finished]: now, updatedAt: now } }
		);
	}
	if (kind === "weekly") {
		await payWeeklyStar(db, steamId, board._id, period, now);
	}
}

/** Pays the weekly star once every operation of the week is finished. */
async function payWeeklyStar(
	db: Db,
	steamId: string,
	boardId: string,
	period: string,
	now: Date
): Promise<void> {
	const boards = db.collection<StoredRotationBoard>(CONTRACT_ROTATION);
	const board = await boards.findOne({ _id: boardId });
	const all = board ? contractsOf(board) : [];
	if (
		!board ||
		all.length === 0 ||
		starDone(board) ||
		!all.every((contract) => finishedAt(board, contract))
	) {
		return;
	}
	const star: RotationPayoutEntry = {
		bars: CONTRACT_ROTATION_STAR_REWARD.bars,
		contractId: CONTRACT_ROTATION_STAR_ID,
		kind: "star",
		period,
		title: "Weekly star",
		xp: CONTRACT_ROTATION_STAR_REWARD.xp,
	};
	await payContracts(db, steamId, [star], now);
	await boards.updateOne(
		{ _id: boardId, starAt: null },
		{ $set: { starAt: now, updatedAt: now } }
	);
}

function syncContract(
	contract: ContractRotationEntry,
	stored: StoredRotationBoard,
	tracked: ReadonlySet<string>
): RotationSyncContract {
	return {
		bars: contract.reward.bars,
		description: contract.description,
		done: finishedAt(stored, contract) !== null,
		goal: contract.goal,
		id: contract.id,
		progress: progressOf(stored, contract),
		title: contract.title,
		tracked: tracked.has(contract.id) && stillOpen(stored, contract),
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
	const [dailyBoard, weeklyBoard, tracked] = await Promise.all([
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
		readTrackedContracts(db, steamId),
	]);
	return {
		daily: {
			contracts: contractsOf(dailyBoard).map((entry) =>
				syncContract(entry, dailyBoard, tracked)
			),
			resetsAt: Math.floor(Date.parse(resets.daily) / 1000),
		},
		weekly: {
			contracts: contractsOf(weeklyBoard).map((entry) =>
				syncContract(entry, weeklyBoard, tracked)
			),
			resetsAt: Math.floor(Date.parse(resets.weekly) / 1000),
			star: {
				bars: CONTRACT_ROTATION_STAR_REWARD.bars,
				done: starDone(weeklyBoard),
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
 * payouts the answer still has room for, and `taker` who gets them.
 */
export async function countRotationSync(
	db: Db,
	sync: RotationSyncReport,
	fallback: Readonly<Record<string, unknown>> | null,
	room: number,
	taker: RewardTaker,
	now: Date
): Promise<RotationSyncNews> {
	await countSync(db, sync, fallback, now);
	const payouts = await claimRotationPayouts(
		db,
		taker,
		Math.min(room, CONTRACT_PAYOUT_NEWS_MAX),
		now
	);
	return { board: await syncBoard(db, sync.steamId, now), payouts };
}
