// Daily orders and weekly operations: the rotating contracts on the
// Contracts tab and in the !renown menu. The API keeps each merc's progress,
// rerolls and pay (apps/server contract-rotation-store.ts); this file holds the rules
// every part shares, so the API, every game server and the site agree on
// the same board.
//
// - Three daily orders, new at 00:00 UTC. Five to seven weekly operations,
//   new on Tuesday 00:00 UTC. Both are picked by a random number seeded with
//   the UTC day or the week, so the picks need no database: the same day
//   gives the same orders everywhere.
// - A contract id holds everything needed to build it again:
//   `daily-2026-11-30-giants`, or `daily-2026-11-30-r1-tanks` after the
//   merc's first reroll that day. The goal, map and mission come from a
//   random number seeded with the id.
// - Progress comes from the stats a game server already reports in its sync
//   (StatKey in index.ts). Nothing here invents a stat.
// - Finishing all of the week's operations earns the weekly star.
//
// Pay is XP (paid in game by the server that reports the finish) and
// Australium bars.
//
// The rules are split by concept: this file holds the types, the tuning and
// the UTC days and weeks; contract-rotation-pools.ts the contract templates
// and missions; contract-rotation-board.ts the ids, contracts and boards;
// contract-rotation-progress.ts what a sync's stats add. They import only the
// mission catalog and lib/, so the server and the site can hold the same
// copy.

import { DAY_MS, isoDay } from "./lib/calendar";
import {
	contractWeekNumber,
	WEEK_START_UTC_DAY,
	weekStartMs,
} from "./lib/rotation-calendar";

export type ContractRotationKind = "daily" | "weekly";

/** Where an order counts: anywhere, on one map, or in one mission. */
export type ContractRotationScope = "any" | "map" | "mission";

/** The stats the rotation reads. Every one is a StatKey a game server
 *  reports in its sync and only ever counts up. */
export type ContractRotationStatKey =
	| "assists"
	| "bombResets"
	| "creditsCollected"
	| "damage"
	| "giantsKilled"
	| "healing"
	| "missionsCompleted"
	| "revives"
	| "robotsKilled"
	| "sentryBustersDestroyed"
	| "tanksDestroyed"
	| "wavesCleared";

export const CONTRACT_ROTATION_STAT_KEYS: readonly ContractRotationStatKey[] = [
	"assists",
	"bombResets",
	"creditsCollected",
	"damage",
	"giantsKilled",
	"healing",
	"missionsCompleted",
	"revives",
	"robotsKilled",
	"sentryBustersDestroyed",
	"tanksDestroyed",
	"wavesCleared",
];

/** What a contract pays. */
export interface ContractRotationReward {
	bars: number;
	xp: number;
}

export interface ContractRotationTemplate {
	describe: (goal: string, place: string) => string;
	goals: readonly number[];
	/** Lower-case letters only: it is the last part of a contract id. */
	key: string;
	scope: ContractRotationScope;
	statKey: ContractRotationStatKey;
	title: string;
	xp: number;
}

/** One contract as the rules build it, before any merc's progress. */
export interface ContractRotationEntry {
	description: string;
	goal: number;
	id: string;
	kind: ContractRotationKind;
	mapId: string | null;
	missionId: string | null;
	/** The UTC day (daily) or the Tuesday the week starts (weekly). */
	periodKey: string;
	reward: ContractRotationReward;
	scope: ContractRotationScope;
	statKey: ContractRotationStatKey;
	templateKey: string;
	title: string;
}

/** One contract in `GET /api/renown/contracts/rotation`. */
export interface ContractRotationContractAnswer {
	completedAt?: string;
	description: string;
	goal: number;
	id: string;
	mapId?: string;
	missionId?: string;
	progress: number;
	reward: ContractRotationReward;
	statKey: string;
	title: string;
	/** The merc follows it in game. Left out when they do not. */
	tracked?: true;
}

/** `GET /api/renown/contracts/rotation`. Signed out: no progress, no
 *  rerolls, and no `freeReroll` or `rerollItems`. */
export interface ContractRotationAnswer {
	daily: {
		contracts: ContractRotationContractAnswer[];
		freeReroll?: boolean;
		rerollItems?: number;
		rerollsLeft: number;
		resetsAt: string;
	};
	/** Contracts the merc has finished, all time: season contracts, daily
	 *  orders and weekly operations, each counted once. The site's ConTracker
	 *  is plated by it. Not sent to a guest. */
	finished?: number;
	weekly: {
		bonus: { completed: boolean; reward: ContractRotationReward };
		contracts: ContractRotationContractAnswer[];
		resetsAt: string;
	};
}

/** `POST /api/renown/contracts/reroll`. */
export interface ContractRerollAnswer {
	contract: ContractRotationContractAnswer;
	rerollsLeft: number;
}

/** `POST /api/renown/contracts/track`: every contract tracked now. */
export interface ContractTrackAnswer {
	tracked: string[];
}

/** Open contracts a merc can track at once: what fits the side panel. */
export const CONTRACT_TRACK_MAX = 3;

export const CONTRACT_ROTATION_DAY_MS = DAY_MS;
/** Tuesday, in Date#getUTCDay (lib/rotation-calendar.ts). */
export const CONTRACT_ROTATION_WEEKLY_RESET_DAY = WEEK_START_UTC_DAY;
export const CONTRACT_ROTATION_DAILY_COUNT = 3;
export const CONTRACT_ROTATION_WEEKLY_MIN = 5;
export const CONTRACT_ROTATION_WEEKLY_MAX = 7;
/** One free reroll a day, for a daily order. Contract Rerolls (daily duty)
 *  give more, and one swaps a daily order or a weekly operation. */
export const CONTRACT_ROTATION_FREE_REROLLS = 1;

/** Pay. The owner tunes these; the API reads them from here. */
export const CONTRACT_ROTATION_DAILY_BARS = 1;
export const CONTRACT_ROTATION_WEEKLY_BARS = 3;
export const CONTRACT_ROTATION_STAR_REWARD: ContractRotationReward = {
	bars: 9,
	xp: 5000,
};
/** The weekly star's id in payouts and bar ledger keys. */
export const CONTRACT_ROTATION_STAR_ID = "weekly-star";

// ---------- Days and weeks, in UTC ----------

/** 00:00 UTC of the day `now` falls in. */
export function rotationDayStart(now: number): number {
	return Math.floor(now / CONTRACT_ROTATION_DAY_MS) * CONTRACT_ROTATION_DAY_MS;
}

/** The last Tuesday 00:00 UTC at or before `now`. */
export function rotationWeekStart(now: number): number {
	return weekStartMs(new Date(now));
}

/** The day's key, as in contract ids: "2026-11-30". */
export function rotationDayKey(now: number): string {
	return isoDay(rotationDayStart(now));
}

/** The week's key: the Tuesday it started on. */
export function rotationWeekKey(now: number): string {
	return isoDay(rotationWeekStart(now));
}

/** The next resets after `now`, as ISO times. */
export function rotationResets(now: number): { daily: string; weekly: string } {
	return {
		daily: new Date(
			rotationDayStart(now) + CONTRACT_ROTATION_DAY_MS
		).toISOString(),
		weekly: new Date(
			rotationWeekStart(now) + 7 * CONTRACT_ROTATION_DAY_MS
		).toISOString(),
	};
}

/** The key of the period a kind runs in at `now`. */
export function rotationPeriodKey(
	kind: ContractRotationKind,
	now: number
): string {
	return kind === "daily" ? rotationDayKey(now) : rotationWeekKey(now);
}

/**
 * "week-2971": the period of a weekly admin contract at `now`, as the plugin
 * resets its progress (GetContractPeriod in contracts_progress.inc) and the
 * API keys its payouts and bars. It turns over on Tuesday 00:00 UTC; see
 * contractWeekNumber in lib/rotation-calendar.ts for the numbering.
 */
export function contractWeekPeriod(now: number): string {
	return `week-${contractWeekNumber(new Date(now))}`;
}

/**
 * The numbers a weekly contract's period can have at `now`. `current` is the
 * one of contractWeekPeriod. `legacy` is the one of a plugin built before
 * weeks turned on Tuesday: whole weeks since 1 January 1970, Thursday to
 * Wednesday. It equals `current` from Thursday to Monday and is one lower on
 * Tuesday and Wednesday. The API keys the payouts of a sync that names no
 * period by `legacy`, so a game server that still runs such a plugin is not
 * paid a second time for last week's contracts in the two days its week
 * turns later than the API's.
 */
export function contractWeekNumbers(now: number): {
	current: number;
	legacy: number;
} {
	return {
		current: contractWeekNumber(new Date(now)),
		legacy: Math.floor(now / (7 * DAY_MS)),
	};
}
