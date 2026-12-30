import type { EliteXpAward } from "./elite-xp";
import type { TfClassId } from "./live-match";
import type { RunAfk } from "./run-afk";
import type { TimerCategory, TimerTrack } from "./timer";
import type { TimerInvalid } from "./timer-invalid";
import type { TimerJudgement } from "./timer-records";

// Timed missions: the shapes the API answers with. Part of the timer rules in
// timer.ts, which re-exports this file.

// What the API answers. Times are milliseconds; dates are ISO strings.

export interface TimerSquadMember {
	/** Their AFK time in the run; missing when there was none (run-afk.ts). */
	afk?: RunAfk | null;
	/** The class the merc ended the run on. Null when the server sent none. */
	classId?: TfClassId | null;
	/** The merc's 2-letter country (country-boards.ts); null when hidden or unknown. */
	country?: string | null;
	displayName: string;
	/** False for a merc who joined after the first wave. */
	fromStart: boolean;
	steamId: string;
}

/** One run on a board. A run shows once, at its place. */
export interface TimerBoardRow {
	finishedAt: string;
	/** Behind the top time; 0 for the top row. */
	gapMs: number;
	/** Lost waves the squad played again; not in the time. Missing from an older API. */
	lostTries?: number;
	place: number;
	points: number;
	runId: string;
	/**
	 * Set when a wave was played with a RED seat empty (short-handed.ts):
	 * the fewest mercs on RED. Missing from an older API.
	 */
	shortHanded?: number | null;
	splitsMs: readonly number[];
	squad: readonly TimerSquadMember[];
	/** The wave the run started at: 1, or later on Blitz. Missing from an older API. */
	startWave?: number;
	timeMs: number;
}

export interface TimerBoard {
	category: TimerCategory;
	/** Mercs with a time on this board. */
	finishers: number;
	missionId: string;
	/** "all" or a season id. */
	period: string;
	rows: readonly TimerBoardRow[];
	/** Runs on this board (each run once), for paging. */
	total: number;
	track: TimerTrack;
	/** The signed-in merc's own best run here, wherever it places. */
	you: TimerBoardRow | null;
}

/** A timed board on the records index, with its top times. */
export interface TimerMissionSummary {
	finishers: number;
	mapId: string;
	missionId: string;
	/** The all-time top run. */
	record: TimerBoardRow | null;
	/** The top run of the current season. */
	seasonRecord: TimerBoardRow | null;
	title: string;
	track: TimerTrack;
	waves: number;
	/** The signed-in merc's personal best and place, all time. */
	you: { place: number; timeMs: number } | null;
}

export interface TimerIndex {
	missions: readonly TimerMissionSummary[];
	seasonId: string;
}

export type TimerFeedKind = "record" | "season-record" | "first-clear";

/** A new record, for the feed of recent records. */
export interface TimerFeedEntry {
	category: TimerCategory;
	finishedAt: string;
	/** Faster than the time it replaced; null when the board was empty. */
	gainMs: number | null;
	kind: TimerFeedKind;
	missionId: string;
	runId: string;
	squad: readonly TimerSquadMember[];
	timeMs: number;
	title: string;
	track: TimerTrack;
}

/** One of a merc's personal bests. */
export interface TimerPersonalBest {
	bestSegmentsMs: readonly number[];
	category: TimerCategory;
	finishedAt: string;
	finishers: number;
	missionId: string;
	place: number;
	points: number;
	runId: string;
	/** The merc's best this season on the same board, or null. */
	seasonBestMs: number | null;
	splitsMs: readonly number[];
	/** The wave the run started at: 1, or later on Blitz. Missing from an older API. */
	startWave?: number;
	timeMs: number;
	title: string;
	track: TimerTrack;
}

/** The fastest one wave of a board was cleared in, and the run that did it. */
export interface TimerWaveRecord {
	finishedAt: string;
	runId: string;
	/** The wave on its own: from the wave before it cleared to this one. */
	segmentMs: number;
	squad: readonly TimerSquadMember[];
	/** The wave's number in the mission; Blitz starts at a later wave. */
	wave: number;
}

/** The wave records of a board: every stored run of the mission and track. */
export interface TimerWaveRecords {
	category: TimerCategory;
	missionId: string;
	/** "all" or a season id. */
	period: string;
	/** Runs the records were read from. */
	runs: number;
	/** The wave records added up over the newest run's waves; null with no run. */
	sumOfBestMs: number | null;
	track: TimerTrack;
	waves: readonly TimerWaveRecord[];
}

export interface TimerRankingRow {
	/**
	 * The class the merc shows as on the podium. Only the top three carry
	 * it; null when the API knows none.
	 */
	classId?: TfClassId | null;
	/** The merc's 2-letter country (country-boards.ts); null when hidden or unknown. */
	country?: string | null;
	displayName: string;
	place: number;
	points: number;
	/** Personal bests that are also the board's top time. */
	records: number;
	/** Boards with a personal best. */
	runs: number;
	steamId: string;
	tierId: string;
}

export interface TimerRanking {
	/** "all" or a season id. */
	period: string;
	/** Mercs with any points. */
	ranked: number;
	rows: readonly TimerRankingRow[];
	you: TimerRankingRow | null;
}

export interface TimerPlayer {
	displayName: string;
	personalBests: readonly TimerPersonalBest[];
	ranking: TimerRankingRow | null;
	seasonRanking: TimerRankingRow | null;
	steamId: string;
}

/** One run with its splits, next to the records it chased. */
export interface TimerRunDetail {
	category: TimerCategory;
	/** What each merc in from the start got for a time under five stars. */
	eliteXp?: EliteXpAward;
	finishedAt: string;
	/** Set on a run that does not count: it holds no place. */
	invalid?: TimerInvalid | null;
	/** Lost waves the squad played again; not in the time. Missing from an older API. */
	lostTries?: number;
	mapId: string;
	missionId: string;
	place: number | null;
	/** The board's top run, for split comparison. */
	record: TimerBoardRow | null;
	runId: string;
	seasonId: string;
	splitsMs: readonly number[];
	squad: readonly TimerSquadMember[];
	startWave: number;
	timeMs: number;
	title: string;
	track: TimerTrack;
}

/** What the game server needs at the start of a run to show live splits. */
export interface TimerCompare {
	category: "any";
	/** Each merc's personal best splits and best waves on this board. */
	mercs: readonly {
		/** The merc's fastest time of each wave of the route. */
		bestSegmentsMs: readonly number[];
		place: number | null;
		personalBestMs: number | null;
		personalBestSplitsMs: readonly number[];
		seasonBestMs: number | null;
		steamId: string;
	}[];
	missionId: string;
	record: {
		displayName: string;
		splitsMs: readonly number[];
		timeMs: number;
	} | null;
	seasonRecord: {
		displayName: string;
		splitsMs: readonly number[];
		timeMs: number;
	} | null;
	track: TimerTrack;
	/** The all-time record of each wave, by its number in the mission. */
	waveRecords: readonly {
		displayName: string;
		segmentMs: number;
		wave: number;
	}[];
}

/** One merc's result on one board, answered to the game server. */
export interface TimerOutcome extends TimerJudgement {
	category: TimerCategory;
	finishers: number;
	/** "all" or the season id. */
	period: string;
	/** The merc's place on the board after this run. */
	place: number;
	steamId: string;
}

export interface TimerSubmitAnswer {
	accepted: boolean;
	/** Set when the run pays Elite XP, with the mercs who get it. */
	eliteXp?: EliteXpAward & { steamIds: readonly string[] };
	/** Set when the run was saved as one that does not count. */
	invalid?: TimerInvalid;
	/** For mercs in from the start only, on every board the run counts on. */
	outcomes: readonly TimerOutcome[];
	runId: string;
}
