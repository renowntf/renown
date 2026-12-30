import {
	type EliteXpRates,
	eliteXpForRun,
	judgeTimedRun,
	mergeBestSegments,
	TIMER_ALL_TIME,
	type TimedRunSubmission,
	type TimerFeedKind,
	type TimerJudgement,
	type TimerOutcome,
	type TimerSubmitAnswer,
	timedRunFinishers,
	timerCategoriesForSquad,
	timerSizeCategory,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { eliteXpAnswer, oweEliteXp } from "./elite-xp";
import { isDuplicateKey } from "./lib/mongo-once";
import { placeOnBoard, readBoardTop, squadOf } from "./timer-boards";
import {
	type Held,
	heldBy,
	pbId,
	type StoredSquadMember,
	type StoredTimedRun,
	type StoredTimerFeed,
	type StoredTimerPb,
	TIMED_RUNS,
	TIMER_FEED,
	TIMER_PBS,
	type TimerBoardKey,
} from "./timer-store";
import { countsOnCategory, forgetWaveRecords } from "./timer-wave-records";

// Submitting a run: store it once, judge it for every merc in from the start
// on every board it counts on, keep their personal bests and the records feed.

/** Most earlier runs a run judged late is compared with. */
const EARLIER_LIMIT = 20_000;

function displayNameOf(merc: { displayName: string; steamId: string }) {
	return (
		merc.displayName.trim().slice(0, 64) || `Steam ${merc.steamId.slice(-6)}`
	);
}

/**
 * Writes a faster personal best. A slower or equal time never replaces a
 * stored one, even when two runs are written at once. False when a faster
 * time was already there.
 */
async function writePersonalBest(
	db: Db,
	existing: StoredTimerPb | null,
	doc: StoredTimerPb
): Promise<boolean> {
	const collection = db.collection<StoredTimerPb>(TIMER_PBS);
	const { _id, firstSeenAt: _firstSeenAt, ...fields } = doc;
	if (!existing) {
		try {
			await collection.insertOne(doc);
			return true;
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
		}
	}
	const result = await collection.updateOne(
		{ _id, timeMs: { $gt: doc.timeMs } },
		{ $set: fields }
	);
	return result.matchedCount > 0;
}

/** "all" and the season, the periods every run counts in. */
function periods(seasonId: string): string[] {
	return seasonId === TIMER_ALL_TIME
		? [TIMER_ALL_TIME]
		: [TIMER_ALL_TIME, seasonId];
}

/** Every board a run counts on. */
export function boardsOfRun(
	run: Pick<
		StoredTimedRun,
		"missionId" | "mostOnRed" | "seasonId" | "squad" | "track"
	>
): TimerBoardKey[] {
	return timerCategoriesForSquad(
		timedRunFinishers(run).length,
		run.mostOnRed
	).flatMap((category) =>
		periods(run.seasonId).map((period) => ({
			category,
			missionId: run.missionId,
			period,
			track: run.track,
		}))
	);
}

/** Whether a run counts for a board's squad size and period. */
export function onBoard(
	run: Pick<StoredTimedRun, "mostOnRed" | "seasonId" | "squad">,
	board: TimerBoardKey
): boolean {
	return (
		(board.period === TIMER_ALL_TIME || run.seasonId === board.period) &&
		countsOnCategory(run, board.category)
	);
}

/** The waves of a run a merc was AFK for: no best of theirs. Counted from 0. */
export function afkWavesOf(
	merc: Pick<StoredSquadMember, "afk"> | undefined,
	run: Pick<StoredTimedRun, "startWave">
): number[] {
	return (merc?.afk?.waves ?? [])
		.filter((wave) => !wave.counts)
		.map((wave) => wave.wave - run.startWave);
}

function fastest(runs: readonly StoredTimedRun[]): number | null {
	return runs.reduce<number | null>(
		(best, run) => (best === null ? run.timeMs : Math.min(best, run.timeMs)),
		null
	);
}

/** A board as it stood before a run. */
interface BoardBefore {
	recordMs: number | null;
	/** Its earlier runs, for a run judged late; null for a new run. */
	runs: readonly StoredTimedRun[] | null;
}

interface JudgedBoard {
	board: TimerBoardKey;
	outcomes: TimerOutcome[];
	/** What the run means for the board itself: a record or not. */
	record: TimerJudgement;
}

function finished(run: StoredTimedRun, steamId: string): boolean {
	return timedRunFinishers(run).some((merc) => merc.steamId === steamId);
}

/**
 * One merc's finish on one board: judged against their personal best and
 * the record read before the run was written, and kept when it is faster.
 * Answers the run the merc holds on the board afterwards.
 */
async function judgeMerc(
	db: Db,
	run: StoredTimedRun,
	board: TimerBoardKey,
	merc: StoredSquadMember,
	before: BoardBefore,
	now: Date
): Promise<{ held: Held; judgement: TimerJudgement; steamId: string }> {
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const _id = pbId(merc.steamId, board);
	const existing = await pbs.findOne({ _id });
	const judgement = judgeTimedRun(run.timeMs, {
		personalBestMs: before.runs
			? fastest(before.runs.filter((other) => finished(other, merc.steamId)))
			: (existing?.timeMs ?? null),
		recordMs: before.recordMs,
	});
	const bestSegmentsMs = mergeBestSegments(
		existing?.bestSegmentsMs,
		run.splitsMs,
		afkWavesOf(merc, run)
	);
	if (
		judgement.improvedPersonalBest &&
		(await writePersonalBest(db, existing, {
			_id,
			bestSegmentsMs,
			category: board.category,
			displayName: merc.displayName,
			finishedAt: run.finishedAt,
			firstSeenAt: now,
			mapId: run.mapId,
			missionId: run.missionId,
			period: board.period,
			runId: run._id,
			splitsMs: run.splitsMs,
			steamId: merc.steamId,
			timeMs: run.timeMs,
			track: run.track,
			updatedAt: now,
		}))
	) {
		return {
			held: heldBy({ ...run, runId: run._id }),
			judgement,
			steamId: merc.steamId,
		};
	}
	// Not a personal best, but its waves still count for the best segments.
	const current = await pbs.findOneAndUpdate(
		{ _id },
		{ $set: { bestSegmentsMs, displayName: merc.displayName, updatedAt: now } },
		{ returnDocument: "after" }
	);
	const kept = current ?? existing;
	return {
		held: kept ? heldBy(kept) : heldBy({ ...run, runId: run._id }),
		judgement,
		steamId: merc.steamId,
	};
}

/** Judges a run for every merc in from the start on one board. */
async function judgeBoard(
	db: Db,
	run: StoredTimedRun,
	board: TimerBoardKey,
	earlier: readonly StoredTimedRun[] | null,
	now: Date
): Promise<JudgedBoard> {
	// The record is read once, before any merc of this run is written, so
	// every merc of the run is judged against the same time.
	const runs = earlier?.filter((other) => onBoard(other, board)) ?? null;
	const recordMs = runs
		? fastest(runs)
		: ((await readBoardTop(db, board))?.timeMs ?? null);
	const finishers = timedRunFinishers(run);
	const judged = await Promise.all(
		finishers.map((merc) =>
			judgeMerc(db, run, board, merc, { recordMs, runs }, now)
		)
	);
	const outcomes = await Promise.all(
		judged.map(async ({ held, judgement, steamId }) => {
			const standing = await placeOnBoard(db, board, held);
			return {
				...judgement,
				category: board.category,
				finishers: standing.finishers,
				period: board.period,
				place: standing.place,
				steamId,
			};
		})
	);
	return {
		board,
		outcomes,
		record: judgeTimedRun(run.timeMs, { personalBestMs: null, recordMs }),
	};
}

/** The feed entry a run earns on one board, if any. */
function feedKind(
	judged: JudgedBoard,
	all: readonly JudgedBoard[]
): TimerFeedKind | null {
	if (!judged.record.record) {
		return null;
	}
	if (judged.board.period === TIMER_ALL_TIME) {
		return "record";
	}
	// A season record that is also the all-time record shows as the record.
	const allTime = all.find(
		(entry) =>
			entry.board.category === judged.board.category &&
			entry.board.period === TIMER_ALL_TIME
	);
	return allTime?.record.record ? null : "season-record";
}

/** Puts the records a run set on the feed, once per run and board. */
export async function writeFeed(
	db: Db,
	run: StoredTimedRun,
	judged: readonly JudgedBoard[],
	now: Date
): Promise<void> {
	const feed = db.collection<StoredTimerFeed>(TIMER_FEED);
	const squad = squadOf(run);
	await Promise.all(
		judged.map(async (entry) => {
			const kind = feedKind(entry, judged);
			if (!kind) {
				return;
			}
			try {
				await feed.insertOne({
					_id: `${run._id}:${entry.board.category}:${entry.board.period}`,
					category: entry.board.category,
					createdAt: now,
					finishedAt: run.finishedAt,
					gainMs: entry.record.recordGainMs,
					kind,
					missionId: run.missionId,
					period: entry.board.period,
					runId: run._id,
					squad,
					timeMs: run.timeMs,
					track: run.track,
				});
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
			}
		})
	);
}

/**
 * Judges a stored run on every board it counts on, writes the feed and keeps
 * the outcomes. `earlier` is null for a new run: the boards then still say
 * how they stood before it.
 */
async function judgeRun(
	db: Db,
	run: StoredTimedRun,
	earlier: readonly StoredTimedRun[] | null,
	now: Date
): Promise<TimerOutcome[]> {
	// Each board has its own personal bests, so the boards are judged at once.
	const judged = await Promise.all(
		boardsOfRun(run).map((board) => judgeBoard(db, run, board, earlier, now))
	);
	await writeFeed(db, run, judged, now);
	const outcomes = judged.flatMap((entry) => entry.outcomes);
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	await runs.updateOne(
		{ _id: run._id, outcomes: null },
		{ $set: { outcomes } }
	);
	return outcomes;
}

/**
 * Judges a run whose first try stopped half way. Some of its personal bests
 * may be written already, so it is judged against the runs that finished
 * before it and not against the boards. Doing it twice changes nothing.
 */
export async function finishJudging(
	db: Db,
	run: StoredTimedRun
): Promise<TimerOutcome[]> {
	const earlier = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.find(
			{
				finishedAt: { $lt: run.finishedAt },
				invalid: null,
				missionId: run.missionId,
				track: run.track,
			},
			{ projection: { outcomes: 0, splitsMs: 0 } }
		)
		.limit(EARLIER_LIMIT)
		.toArray();
	forgetWaveRecords(run.missionId);
	return await judgeRun(db, run, earlier, new Date(run.receivedAt));
}

export interface SubmitResult {
	answer: TimerSubmitAnswer;
	repeat: boolean;
}

function storedAnswer(run: StoredTimedRun): SubmitResult {
	return {
		answer: {
			accepted: true,
			...eliteXpAnswer(run),
			...(run.invalid ? { invalid: run.invalid } : {}),
			outcomes: run.outcomes ?? [],
			runId: run._id,
		},
		repeat: true,
	};
}

/**
 * Stores a run, judges it for every merc in from the start on every board it
 * counts on, and keeps their personal bests and the records feed. A run that
 * does not count (`invalid`) is only stored. A run that is already stored
 * answers what it answered the first time, and is judged now when the first
 * try stopped before that. A run faster than five stars owes
 * its mercs Elite XP at these rates (elite-xp.ts).
 */
export async function submitTimedRun(
	db: Db,
	run: TimedRunSubmission,
	seasonId: string,
	eliteRates: EliteXpRates,
	now: Date
): Promise<SubmitResult> {
	const id = `${run.serverId}:${run.runId}`;
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	const known = await runs.findOne({ _id: id });
	if (known) {
		// Owed already, unless the first try stopped half way.
		await oweEliteXp(db, known, now);
		return known.outcomes || known.invalid
			? storedAnswer(known)
			: storedAnswer({ ...known, outcomes: await finishJudging(db, known) });
	}
	const eliteXp = eliteXpForRun(run, eliteRates);
	const finishers = timedRunFinishers(run);
	// The mercs who came in later were on RED too: with them the run may be a
	// Big Squad one, however few were in from the start.
	const mostOnRed = Math.max(run.squadSize ?? 0, run.squad.length);
	const finishedAt = new Date(run.finishedAt).toISOString();
	const squad: StoredSquadMember[] = run.squad.map((merc) => ({
		...(merc.afk ? { afk: merc.afk } : {}),
		className: merc.className,
		displayName: displayNameOf(merc),
		fromStart: merc.fromStart,
		steamId: merc.steamId,
	}));
	const stored: StoredTimedRun = {
		_id: id,
		category: timerSizeCategory(finishers.length),
		...(eliteXp ? { eliteXp } : {}),
		finishedAt,
		...(run.invalid ? { invalid: run.invalid } : {}),
		...(run.lostTries ? { lostTries: run.lostTries } : {}),
		...(run.lowestTeamSize ? { lowestTeamSize: run.lowestTeamSize } : {}),
		mapId: run.mapId,
		missionId: run.missionId,
		...(mostOnRed > finishers.length ? { mostOnRed } : {}),
		outcomes: run.invalid ? [] : null,
		receivedAt: now,
		seasonId,
		serverId: run.serverId,
		serverRunId: run.runId,
		splitsMs: [...run.splitsMs],
		squad,
		startWave: run.startWave,
		timeMs: run.durationMs,
		track: run.track,
	};
	try {
		await runs.insertOne(stored);
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		const raced = await runs.findOne({ _id: id });
		if (raced) {
			return storedAnswer(raced);
		}
		throw error;
	}
	if (run.invalid) {
		return { ...storedAnswer(stored), repeat: false };
	}
	await oweEliteXp(db, stored, now);
	// The mission's wave records count this run from now on.
	forgetWaveRecords(run.missionId);
	const outcomes = await judgeRun(db, stored, null, now);
	return {
		answer: {
			accepted: true,
			...eliteXpAnswer(stored),
			outcomes,
			runId: id,
		},
		repeat: false,
	};
}
