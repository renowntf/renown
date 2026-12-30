import {
	compareTimedRuns,
	type EliteXpAward,
	type RunAfk,
	type TimerCategory,
	type TimerFeedKind,
	type TimerInvalid,
	type TimerOutcome,
	type TimerSquadMember,
	type TimerTrack,
} from "@renown/game-data";

// Timed missions: runs, personal bests, records and the rankings built on
// them. The rules live in `@renown/game-data` (timer.ts); the timer modules
// keep them in MongoDB.
//
// - `renown_timed_runs` holds one document per run, keyed serverId:runId.
// - `renown_timer_pbs` holds one document per merc, board and period, the
//   merc's best run there. A board is a mission, track and category.
// - `renown_timer_feed` holds the records feed.
//
// This module holds the collection names, the stored shapes and the board
// keys every timer module shares. The rest lives beside it:
//
// - timer-catalog.ts: the mission catalog and mission titles.
// - timer-boards.ts: one board ranked and the place of a run on it.
// - timer-ranking.ts: the points ranking of a period.
// - timer-submit.ts: storing and judging a finished run.
// - timer-late-runs.ts: judging the runs whose first try stopped half way.
// - timer-invalid.ts: runs that do not count, and staff marking them.
// - timer-reads.ts: the player page, a board, the feed and the index.
// - timer-run-reads.ts: one run's page and the split compare.
// - timer-indexes.ts: the MongoDB indexes the boards read through.

export const TIMED_RUNS = "renown_timed_runs";
export const TIMER_PBS = "renown_timer_pbs";
export const TIMER_FEED = "renown_timer_feed";

// MongoDB reads the keys of a sort or an index in the order written, so
// these keep their order instead of the usual sorted keys.

/** Board order: the faster time, then the run finished first. */
// biome-ignore assist/source/useSortedKeys: MongoDB sorts by the keys in order
export const BOARD_ORDER = { timeMs: 1, finishedAt: 1 } as const;

export interface StoredSquadMember {
	/** Their AFK time in the run; missing when there was none. */
	afk?: RunAfk;
	className: string | null;
	displayName: string;
	fromStart: boolean;
	steamId: string;
}

export interface StoredTimedRun {
	_id: string;
	/** The squad size class of the run, from the mercs in from the start. */
	category: Exclude<TimerCategory, "any">;
	/** What it paid each merc in from the start; missing when it paid none. */
	eliteXp?: EliteXpAward;
	finishedAt: string;
	/** Set on a run that does not count; null once staff cleared it. */
	invalid?: TimerInvalid | null;
	/** Lost waves the squad played again; missing when there were none. */
	lostTries?: number;
	/** The fewest mercs on RED when a wave was played short-handed. */
	lowestTeamSize?: number | null;
	mapId: string;
	missionId: string;
	/**
	 * The most mercs on RED at once, when more than the mercs in from the
	 * start: it picks the team class board. Missing on older runs, which stay
	 * on the board they were put on.
	 */
	mostOnRed?: number;
	/** Null until the run was judged on every board. */
	outcomes: TimerOutcome[] | null;
	receivedAt: Date;
	seasonId: string;
	serverId: string;
	serverRunId: string;
	splitsMs: number[];
	squad: StoredSquadMember[];
	startWave: number;
	timeMs: number;
	track: TimerTrack;
}

export interface StoredTimerPb {
	_id: string;
	bestSegmentsMs: number[];
	category: TimerCategory;
	displayName: string;
	finishedAt: string;
	firstSeenAt: Date;
	mapId: string;
	missionId: string;
	period: string;
	runId: string;
	splitsMs: number[];
	steamId: string;
	timeMs: number;
	track: TimerTrack;
	updatedAt: Date;
}

export interface StoredTimerFeed {
	_id: string;
	category: TimerCategory;
	createdAt: Date;
	finishedAt: string;
	gainMs: number | null;
	kind: TimerFeedKind;
	missionId: string;
	period: string;
	runId: string;
	squad: TimerSquadMember[];
	timeMs: number;
	track: TimerTrack;
}

export interface TimerBoardKey {
	category: TimerCategory;
	missionId: string;
	period: string;
	track: TimerTrack;
}

/** The run a merc holds on a board, as the board orders it. */
export interface Held {
	finishedAt: string;
	runId: string;
	timeMs: number;
}

export function heldBy(doc: Held): Held {
	return { finishedAt: doc.finishedAt, runId: doc.runId, timeMs: doc.timeMs };
}

export function pbId(steamId: string, board: TimerBoardKey): string {
	return `${steamId}:${board.missionId}:${board.track}:${board.category}:${board.period}`;
}

export function boardFilter(board: TimerBoardKey) {
	return {
		category: board.category,
		missionId: board.missionId,
		period: board.period,
		track: board.track,
	};
}

/** Board order, with the run id last so equal runs always sort the same. */
export function compareHeld(a: Held, b: Held): number {
	return compareTimedRuns(a, b) || a.runId.localeCompare(b.runId);
}
