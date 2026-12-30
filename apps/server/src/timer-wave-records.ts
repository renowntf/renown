import {
	TIMER_ALL_TIME,
	type TimerCategory,
	type TimerTrack,
	type TimerWaveRecords,
	timedRunFinishers,
	timerCategoriesForSquad,
	waveSegments,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { squadOf } from "./timer-boards";
import { type StoredTimedRun, TIMED_RUNS } from "./timer-store";

// Wave records: the fastest each wave of a board was cleared in, across every
// stored run that counts of the mission and track (not only the personal bests), with the
// run that did it. A run's splits are cumulative, so each wave's own time is
// its split less the split before it. Waves are numbered as in the mission:
// a Blitz run that starts at wave 5 has its first split on wave 5.
//
// The runs of one mission and track are read through an index
// (timer-indexes.ts) and the answer is kept for a minute, so a busy board
// costs one read a minute. A run stored on this API forgets its mission's
// answers at once (timer-submit.ts).

/** Most runs one read of a board's wave records looks at. */
const WAVE_SCAN_LIMIT = 20_000;
/** How long an answer is kept. */
const CACHE_MS = 60_000;
/** Most answers kept at once. */
const CACHE_LIMIT = 256;

export interface WaveRecordsKey {
	category: TimerCategory;
	missionId: string;
	/** "all" or a season id. */
	period: string;
	track: TimerTrack;
}

/** What the wave records read of a stored run. */
export type WaveRun = Pick<
	StoredTimedRun,
	"_id" | "finishedAt" | "mostOnRed" | "splitsMs" | "squad" | "startWave"
>;

export interface WaveBest {
	finishedAt: string;
	runId: string;
	segmentMs: number;
	wave: number;
}

/** Wave record order: the faster wave, then the run finished first. */
function compareWaves(a: WaveBest, b: WaveBest): number {
	return (
		a.segmentMs - b.segmentMs ||
		a.finishedAt.localeCompare(b.finishedAt) ||
		a.runId.localeCompare(b.runId)
	);
}

/** Each wave's own time in a run, numbered from the run's start wave. */
export function runWaves(
	run: Pick<WaveRun, "_id" | "finishedAt" | "splitsMs" | "startWave">
): WaveBest[] {
	const start = Math.max(1, run.startWave || 1);
	return waveSegments(run.splitsMs).map((segmentMs, index) => ({
		finishedAt: run.finishedAt,
		runId: run._id,
		segmentMs,
		wave: start + index,
	}));
}

/**
 * The best time of every wave across the runs, by wave number. On a tie the
 * run finished first keeps the record, as on the boards.
 */
export function bestWaves(
	runs: readonly Pick<
		WaveRun,
		"_id" | "finishedAt" | "splitsMs" | "startWave"
	>[]
): WaveBest[] {
	const best = new Map<number, WaveBest>();
	for (const run of runs) {
		for (const entry of runWaves(run)) {
			const held = best.get(entry.wave);
			if (!held || compareWaves(entry, held) < 0) {
				best.set(entry.wave, entry);
			}
		}
	}
	return [...best.values()].sort((a, b) => a.wave - b.wave);
}

/**
 * Sum of best: the wave records added up over the waves of the newest run,
 * the route as it is played now. Null with no run.
 */
export function sumOfBestWaves(
	best: readonly WaveBest[],
	runs: readonly Pick<
		WaveRun,
		"_id" | "finishedAt" | "splitsMs" | "startWave"
	>[]
): number | null {
	let newest: (typeof runs)[number] | undefined;
	for (const run of runs) {
		if (
			!newest ||
			run.finishedAt > newest.finishedAt ||
			(run.finishedAt === newest.finishedAt && run._id > newest._id)
		) {
			newest = run;
		}
	}
	if (!newest || newest.splitsMs.length === 0) {
		return null;
	}
	const byWave = new Map(best.map((entry) => [entry.wave, entry.segmentMs]));
	let total = 0;
	for (const entry of runWaves(newest)) {
		total += byWave.get(entry.wave) ?? entry.segmentMs;
	}
	return total;
}

/** Whether a run counts on a squad size board, as timer-submit.ts files it. */
export function countsOnCategory(
	run: Pick<WaveRun, "mostOnRed" | "squad">,
	category: TimerCategory
): boolean {
	return (
		category === "any" ||
		timerCategoriesForSquad(
			timedRunFinishers(run).length,
			run.mostOnRed
		).includes(category)
	);
}

/** The wave records of one board, read from its stored runs. */
export async function readWaveRecords(
	db: Db,
	key: WaveRecordsKey
): Promise<TimerWaveRecords> {
	const docs = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.find(
			{
				// A run that does not count sets no wave record.
				invalid: null,
				missionId: key.missionId,
				track: key.track,
				...(key.period === TIMER_ALL_TIME ? {} : { seasonId: key.period }),
			},
			{
				projection: {
					finishedAt: 1,
					mostOnRed: 1,
					splitsMs: 1,
					squad: 1,
					startWave: 1,
				},
			}
		)
		.limit(WAVE_SCAN_LIMIT)
		.toArray();
	const runs: WaveRun[] = docs.filter((run) =>
		countsOnCategory(run, key.category)
	);
	const best = bestWaves(runs);
	const byId = new Map(runs.map((run) => [run._id, run]));
	return {
		category: key.category,
		missionId: key.missionId,
		period: key.period,
		runs: runs.length,
		sumOfBestMs: sumOfBestWaves(best, runs),
		track: key.track,
		waves: best.map((entry) => {
			const run = byId.get(entry.runId);
			return {
				finishedAt: entry.finishedAt,
				runId: entry.runId,
				segmentMs: entry.segmentMs,
				squad: run ? squadOf(run) : [],
				wave: entry.wave,
			};
		}),
	};
}

interface Kept {
	answer: Promise<TimerWaveRecords>;
	at: number;
}

const kept = new Map<string, Kept>();

function cacheKey(key: WaveRecordsKey): string {
	return `${key.missionId}:${key.track}:${key.category}:${key.period}`;
}

/** Forgets the kept answers of one mission, or of every mission. */
export function forgetWaveRecords(missionId?: string): void {
	if (missionId === undefined) {
		kept.clear();
		return;
	}
	for (const entry of kept.keys()) {
		if (entry.startsWith(`${missionId}:`)) {
			kept.delete(entry);
		}
	}
}

/** The wave records of one board, kept for a minute. */
export function readWaveRecordsKept(
	db: Db,
	key: WaveRecordsKey,
	now = Date.now()
): Promise<TimerWaveRecords> {
	const id = cacheKey(key);
	const found = kept.get(id);
	if (found && now >= found.at && now - found.at < CACHE_MS) {
		return found.answer;
	}
	const answer = readWaveRecords(db, key);
	if (kept.size >= CACHE_LIMIT) {
		const oldest = kept.keys().next();
		if (!oldest.done) {
			kept.delete(oldest.value);
		}
	}
	kept.set(id, { answer, at: now });
	// A failed read is never kept.
	answer.catch(() => {
		if (kept.get(id)?.answer === answer) {
			kept.delete(id);
		}
	});
	return answer;
}
