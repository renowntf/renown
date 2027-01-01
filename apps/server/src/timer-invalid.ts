import {
	judgeTimedRun,
	mergeBestSegments,
	type StaffAction,
	type TimerInvalid,
	type TimerInvalidRuns,
	timedRunFinishers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StaffMember } from "./admin-access";
import { squadOf } from "./timer-boards";
import { timerMissionTitle } from "./timer-catalog";
import {
	compareHeld,
	heldBy,
	pbId,
	type StoredTimedRun,
	type StoredTimerFeed,
	type StoredTimerPb,
	TIMED_RUNS,
	TIMER_FEED,
	TIMER_PBS,
	type TimerBoardKey,
} from "./timer-store";
import { afkWavesOf, boardsOfRun, onBoard, writeFeed } from "./timer-submit";
import { forgetWaveRecords } from "./timer-wave-records";

// Runs that do not count (game-data timer-invalid.ts): the list a board shows
// under its places, and staff marking a saved run invalid or valid again.
// The boards rank personal bests, so a change works out again the bests of
// the run's own mercs from their other runs. Every change is kept in
// `renown_timer_mod_log` with who, when and why.

export const TIMER_MOD_LOG = "renown_timer_mod_log";

/** Most invalid runs a board lists. */
const LIST_LIMIT = 50;
/** Most runs of one mission and track a read looks at. */
const RUN_SCAN_LIMIT = 20_000;
/** Times the bests are worked out again when a run came in meanwhile. */
const REBUILD_TRIES = 3;

export interface StoredTimerMark {
	_id: string;
	action: "invalid" | "valid";
	at: Date;
	by: { id: string; name: string };
	missionId: string;
	reason: string;
	runId: string;
}

/** The newest marks, as the staff log lists them. */
export async function readTimerMarks(
	db: Db,
	limit: number
): Promise<StaffAction[]> {
	const marks = await db
		.collection<StoredTimerMark>(TIMER_MOD_LOG)
		.find({})
		.sort({ at: -1 })
		.limit(limit)
		.toArray();
	return marks.map((mark) => ({
		at: mark.at.toISOString(),
		by: mark.by.name,
		id: mark._id,
		label:
			mark.action === "invalid" ? "Marked a run invalid" : "Marked a run valid",
		reason: mark.reason,
		target: timerMissionTitle(mark.missionId),
	}));
}

/** The runs of one board that do not count, the newest first. */
export async function readInvalidRuns(
	db: Db,
	board: TimerBoardKey
): Promise<TimerInvalidRuns> {
	const docs = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.find({
			invalid: { $ne: null },
			missionId: board.missionId,
			track: board.track,
		})
		.sort({ finishedAt: -1 })
		.limit(RUN_SCAN_LIMIT)
		.toArray();
	const runs = docs.filter((run) => onBoard(run, board));
	return {
		rows: runs.slice(0, LIST_LIMIT).flatMap((run) =>
			run.invalid
				? [
						{
							finishedAt: run.finishedAt,
							invalid: run.invalid,
							lostTries: run.lostTries ?? 0,
							runId: run._id,
							squad: squadOf(run),
							timeMs: run.timeMs,
						},
					]
				: []
		),
		total: runs.length,
	};
}

/** Writes a merc's best on a board again, from the runs that count. */
async function rebuildBest(
	db: Db,
	board: TimerBoardKey,
	steamId: string,
	counted: readonly StoredTimedRun[],
	now: Date
): Promise<void> {
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const _id = pbId(steamId, board);
	const mine = counted
		.filter(
			(run) =>
				onBoard(run, board) &&
				timedRunFinishers(run).some((merc) => merc.steamId === steamId)
		)
		.sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
	const [best] = [...mine].sort((a, b) =>
		compareHeld(heldBy({ ...a, runId: a._id }), heldBy({ ...b, runId: b._id }))
	);
	const [first] = mine;
	const newest = mine.at(-1);
	if (!(best && first && newest)) {
		await pbs.deleteOne({ _id });
		return;
	}
	const bestSegmentsMs = mine.reduce<number[]>(
		(segments, run) =>
			mergeBestSegments(
				segments,
				run.splitsMs,
				afkWavesOf(
					run.squad.find((merc) => merc.steamId === steamId),
					run
				)
			),
		[]
	);
	await pbs.replaceOne(
		{ _id },
		{
			bestSegmentsMs,
			category: board.category,
			displayName:
				newest.squad.find((merc) => merc.steamId === steamId)?.displayName ??
				"",
			finishedAt: best.finishedAt,
			firstSeenAt: new Date(first.receivedAt),
			mapId: best.mapId,
			missionId: best.missionId,
			period: board.period,
			runId: best._id,
			splitsMs: best.splitsMs,
			steamId,
			timeMs: best.timeMs,
			track: best.track,
			updatedAt: now,
		},
		{ upsert: true }
	);
}

/**
 * Works out again what a run's mercs hold, from the runs that count, and
 * answers those. A run that is saved meanwhile may have written its best just
 * before the older one: then it is done again with that run in it.
 */
async function rebuildBests(
	db: Db,
	run: StoredTimedRun,
	now: Date
): Promise<StoredTimedRun[]> {
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	const ranked = { invalid: null, missionId: run.missionId, track: run.track };
	let counted: StoredTimedRun[] = [];
	for (let tries = 0; tries < REBUILD_TRIES; tries += 1) {
		const read = await runs.find(ranked).limit(RUN_SCAN_LIMIT).toArray();
		await Promise.all(
			boardsOfRun(run).flatMap((board) =>
				timedRunFinishers(run).map((merc) =>
					rebuildBest(db, board, merc.steamId, read, now)
				)
			)
		);
		counted = read;
		const saved = await runs.countDocuments(ranked, { limit: RUN_SCAN_LIMIT });
		if (saved === read.length) {
			break;
		}
	}
	return counted;
}

/** Puts the records a run set back on the feed, as they stood that day. */
async function restoreFeed(
	db: Db,
	run: StoredTimedRun,
	counted: readonly StoredTimedRun[]
): Promise<void> {
	const judged = boardsOfRun(run).map((board) => {
		const before = counted
			.filter((entry) => entry._id !== run._id && onBoard(entry, board))
			.filter((entry) => entry.finishedAt < run.finishedAt)
			.map((entry) => entry.timeMs);
		return {
			board,
			outcomes: [],
			record: judgeTimedRun(run.timeMs, {
				personalBestMs: null,
				recordMs: before.length > 0 ? Math.min(...before) : null,
			}),
		};
	});
	await writeFeed(db, run, judged, new Date(run.receivedAt));
}

/**
 * Marks a saved run invalid, or valid again, and works out again what its
 * mercs hold. Answers the run's mark, or null with no such run. A repeat
 * changes no mark and writes no log line, but it does finish a change that
 * broke off half way.
 */
export async function markTimedRun(
	db: Db,
	runId: string,
	change: { reason: string; valid: boolean },
	staff: StaffMember,
	now: Date
): Promise<{ invalid: TimerInvalid | null } | null> {
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	const known = await runs.findOne({ _id: runId });
	if (!known) {
		return null;
	}
	const changed = await runs.updateOne(
		{ _id: runId, invalid: change.valid ? { $ne: null } : null },
		{
			$set: { invalid: change.valid ? null : { reason: "staff", wave: 0 } },
		}
	);
	if (changed.matchedCount > 0) {
		await db.collection<StoredTimerMark>(TIMER_MOD_LOG).insertOne({
			_id: crypto.randomUUID(),
			action: change.valid ? "valid" : "invalid",
			at: now,
			by: { id: staff.id, name: staff.name },
			missionId: known.missionId,
			reason: change.reason,
			runId,
		});
	}
	const run = (await runs.findOne({ _id: runId })) ?? known;
	const counted = await rebuildBests(db, run, now);
	if (run.invalid) {
		await db.collection<StoredTimerFeed>(TIMER_FEED).deleteMany({ runId });
	} else {
		await restoreFeed(db, run, counted);
	}
	forgetWaveRecords(run.missionId);
	return { invalid: run.invalid ?? null };
}
