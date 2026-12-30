// Timed missions: the run timer, records and leaderboards, kept the way surf,
// bhop and jump servers keep them. A run is timed from the moment its first
// wave starts to the moment its last wave is cleared, to the millisecond,
// with a split at every wave cleared. Records are kept all time and per
// season, for every mission, track and squad size.
//
// This file stands on its own, so the portal, the API and the tests can each
// use it without the rest of the game data. The game server plugin follows
// the same rules; keep `renown/timer.inc` in step with the numbers here.
// Formatting, splits, records and points are in timer-records.ts, the API
// shapes in timer-api.ts, runs that do not count in timer-invalid.ts; this
// file re-exports all three.

import type { RunAfk } from "./run-afk";
import type { TimerInvalid } from "./timer-invalid";

/**
 * The routes a mission can be timed on. Each is its own board, the way a
 * surf map has a main track and bonus tracks.
 * - `mission`: the whole mission from wave 1 (the Missions playlist).
 * - `blitz`: the Blitz route, which starts at a late wave.
 * - `elite`: the whole mission under Elite Ops modifiers.
 * Expeditions have no end, so they keep their best-wave board instead.
 */
export const TIMER_TRACKS = ["mission", "blitz", "elite"] as const;
export type TimerTrack = (typeof TIMER_TRACKS)[number];

export const TIMER_TRACK_LABELS: Readonly<Record<TimerTrack, string>> = {
	blitz: "Blitz",
	elite: "Elite Ops",
	mission: "Full mission",
};

/** The track a run is timed on, from the playlist it was played on. */
export function timerTrackForPlaylist(
	playlistId: string | null | undefined
): TimerTrack | null {
	switch (playlistId) {
		case "missions":
		case null:
		case undefined:
			return "mission";
		case "blitz":
			return "blitz";
		case "elite":
			return "elite";
		default:
			return null;
	}
}

export function isTimerTrack(value: unknown): value is TimerTrack {
	return (
		typeof value === "string" &&
		(TIMER_TRACKS as readonly string[]).includes(value)
	);
}

/**
 * Squad size classes. Every run counts on `any`, on the class of its squad
 * size, like the styles of a timer server, and on its team class: `stock`
 * (6 or fewer mercs on RED) or `big` (7 to 10, a Big Squad run).
 */
export const TIMER_CATEGORIES = [
	"any",
	"solo",
	"duo",
	"small",
	"full",
	"stock",
	"big",
] as const;
export type TimerCategory = (typeof TIMER_CATEGORIES)[number];

/** The team classes: the "6 or fewer / 7 to 10" filter of a board. */
export const TIMER_TEAM_CATEGORIES = ["stock", "big"] as const;
export type TimerTeamCategory = (typeof TIMER_TEAM_CATEGORIES)[number];

export const TIMER_CATEGORY_LABELS: Readonly<Record<TimerCategory, string>> = {
	any: "Any squad",
	big: "7 to 10",
	duo: "Duo",
	full: "5+ mercs",
	small: "3-4 mercs",
	solo: "Solo",
	stock: "6 or fewer",
};

export function isTimerCategory(value: unknown): value is TimerCategory {
	return (
		typeof value === "string" &&
		(TIMER_CATEGORIES as readonly string[]).includes(value)
	);
}

/** The squad size class of a run with this many mercs who finished it. */
export function timerSizeCategory(
	squadSize: number
): Exclude<TimerCategory, "any" | TimerTeamCategory> {
	if (squadSize <= 1) {
		return "solo";
	}
	if (squadSize === 2) {
		return "duo";
	}
	if (squadSize <= 4) {
		return "small";
	}
	return "full";
}

/** The team class of a run: `big` once more than 6 mercs were on RED. */
export function timerTeamCategory(mostOnRed: number): TimerTeamCategory {
	return mostOnRed > 6 ? "big" : "stock";
}

/**
 * Every board a run counts on: `any` first, then its size class, then its
 * team class. `mostOnRed` is the most mercs on RED at once in the run (the
 * finishers when the game server did not say).
 */
export function timerCategoriesForSquad(
	squadSize: number,
	mostOnRed = squadSize
): readonly TimerCategory[] {
	return [
		"any",
		timerSizeCategory(squadSize),
		timerTeamCategory(Math.max(squadSize, mostOnRed)),
	];
}

/** "all" is the all-time board; a season id is that season's board. */
export const TIMER_ALL_TIME = "all";

// Limits a run must keep to be believable. A game server that reports a run
// outside them is refused, the way timer servers refuse a zone skip.

/** Mercs a run can list. A TF2 server holds at most this many players. */
export const TIMER_MAX_SQUAD = 10;
/** No wave of a real mission is cleared faster than this. */
export const TIMER_MIN_WAVE_MS = 15_000;
/** A run longer than this is not a speed run; it stays off the boards. */
export const TIMER_MAX_RUN_MS = 4 * 60 * 60 * 1000;
/** Most lost tries a run reports; a game server sends no more than this. */
export const TIMER_MAX_LOST_TRIES = 999;
/** Most waves a route can have (Expeditions are not timed). */
export const TIMER_MAX_WAVES = 64;

export interface TimedRunMerc {
	/** Their AFK time in the run (run-afk.ts); only sent when there is some. */
	afk?: RunAfk;
	/** The merc's class at the end of the run, for example "medic". */
	className: string | null;
	displayName: string;
	/**
	 * True when the merc was in the run when its first wave started and is
	 * still in at the end. Only they get the time as a personal best, the
	 * way a timer server stops your timer when you join mid-run.
	 */
	fromStart: boolean;
	steamId: string;
}

/** What a game server reports when a timed run ends with a clear. */
export interface TimedRunSubmission {
	/**
	 * The run time: the winning try of every wave added up. Lost tries and
	 * the breaks between waves are not in it.
	 */
	durationMs: number;
	/** ISO time the last wave was cleared. */
	finishedAt: string;
	/**
	 * The five-star time of the route as the game server played it, for the
	 * Elite XP (elite-xp.ts). Missing from an older plugin and from a run
	 * without star times.
	 */
	fiveStarSeconds?: number;
	/** Set on a run that does not count (timer-invalid.ts). */
	invalid?: TimerInvalid;
	/**
	 * Waves the squad lost on the way and played again. Their time is not in
	 * the run time. Missing from an older plugin, which ended the timed run
	 * at the first lost wave.
	 */
	lostTries?: number;
	/**
	 * Set when a wave was played with a RED seat empty (short-handed.ts):
	 * the fewest mercs on RED. The run still counts; boards mark it.
	 */
	lowestTeamSize?: number;
	mapId: string;
	/** The population file, as `findMissionWaves` reads it. */
	missionId: string;
	runId: string;
	serverId: string;
	/**
	 * The run time at the moment each wave was cleared, one per wave of the
	 * route, in order. The last one is the run time.
	 */
	splitsMs: readonly number[];
	/** Mercs in the server when the last wave was cleared. */
	squad: readonly TimedRunMerc[];
	/**
	 * The most mercs on RED at once in the run (Big Squad: 7 to 10). It picks
	 * the team class board. Missing from an older plugin.
	 */
	squadSize?: number;
	/** The wave the route starts at: 1, or later on Blitz. */
	startWave: number;
	track: TimerTrack;
}

/**
 * Why a submitted run cannot go on the boards, or null when it can.
 * `routeWaves` is the number of waves the route has, when the catalog knows
 * the mission.
 */
export function timedRunProblem(
	run: TimedRunSubmission,
	routeWaves?: number
): string | null {
	if (!Number.isInteger(run.durationMs) || run.durationMs <= 0) {
		return "Run time must be a whole number of milliseconds";
	}
	if (run.durationMs > TIMER_MAX_RUN_MS) {
		return "Run is too long to be timed";
	}
	if (run.splitsMs.length === 0 || run.splitsMs.length > TIMER_MAX_WAVES) {
		return "Run needs one split per wave";
	}
	if (routeWaves !== undefined && run.splitsMs.length !== routeWaves) {
		return "Run splits do not match the mission's waves";
	}
	// A run that does not count may hold skipped waves, which took no time.
	const shortest = run.invalid ? 0 : TIMER_MIN_WAVE_MS;
	let previous = 0;
	for (const split of run.splitsMs) {
		if (!Number.isInteger(split) || split - previous < shortest) {
			return "A wave was cleared faster than a wave can be";
		}
		previous = split;
	}
	if (previous !== run.durationMs) {
		return "The last split must be the run time";
	}
	if (run.squad.length === 0 || run.squad.length > TIMER_MAX_SQUAD) {
		return "Run needs between 1 and 10 mercs";
	}
	const ids = new Set(run.squad.map((merc) => merc.steamId));
	if (ids.size !== run.squad.length) {
		return "A merc is listed twice";
	}
	if (!run.squad.some((merc) => merc.fromStart)) {
		return "Nobody played the run from the start";
	}
	if (!run.squad.some(holdsRunTime)) {
		return "Everyone in from the start was AFK for most of the run";
	}
	return null;
}

/**
 * Whether a run's time is the merc's: in from the first wave, in at the end,
 * and not AFK for most of it (run-afk.ts).
 */
export function holdsRunTime(
	merc: Pick<TimedRunMerc, "fromStart"> & { afk?: RunAfk | null }
): boolean {
	return merc.fromStart && merc.afk?.counts !== false;
}

/** Mercs whose time counts (`holdsRunTime`). */
export function timedRunFinishers(
	run: Pick<TimedRunSubmission, "squad">
): readonly TimedRunMerc[] {
	return run.squad.filter(holdsRunTime);
}

export * from "./timer-api";
export * from "./timer-invalid";
export * from "./timer-records";
