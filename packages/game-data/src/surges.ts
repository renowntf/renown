// Surge events: network-wide Double XP Rushes and Overcharge Storms, the same
// on every Renown server and on the site at the same moment.
//
//   Double XP Rush    5 minutes. Every merc earns one more 1x of play XP
//                     (credits), added next to the other bonuses, never
//                     multiplied by them. Every mode. 8 a day.
//   Overcharge Storm  15 minutes. In Expeditions, charged robots come far
//                     more often (charge rate x3, at most 600 per thousand),
//                     the classes go Overcharged 70 / Australium 22 / Cursed
//                     8, and a charged robot pays 1.5x its XP. Missions,
//                     Blitz and Elite Ops are timed, so they stay as they are.
//                     4 a day.
//
// The day's plan comes from a seed per UTC day, so the API, the site and the
// game servers agree with no extra calls. It leans on the quiet hours (the
// game servers are in Chicago): at least 5 of 8 Rushes and 3 of 4 Storms
// start in a quiet hour. Two events are always at least 30 minutes apart, so
// a Rush and a Storm never overlap. The API can add a Flash Rush when the
// network is nearly empty, and an admin can start or cancel one; those are
// `extra` and `cancelled` in SurgeOverrides.
//
// The plan itself (which surges a day holds, the timeline, the answer) is in
// surge-plan.ts. This file imports only lib/ helpers, so the server and the
// site use the same copy.
// Nothing here is sold, and nothing changes combat for mercs.

import { isRecord } from "./lib/numbers";

export type SurgeKind = "double_xp" | "overcharge";

export const SURGE_KINDS: readonly SurgeKind[] = ["double_xp", "overcharge"];

export interface Surge {
	endsAt: string;
	/** Added by the API or an admin, not by the day's plan. */
	flash: boolean;
	id: string;
	kind: SurgeKind;
	/** ISO times. */
	startsAt: string;
}

export interface SurgesAnswer {
	active: Surge | null;
	now: string;
	/** What starts in the next 24 hours, soonest first. */
	upcoming: Surge[];
}

export interface SurgeKindSettings {
	enabled: boolean;
	minutes: number;
	perDay: number;
}

export interface SurgeConfig {
	double_xp: SurgeKindSettings;
	/** Flash Rushes when the network is nearly empty. */
	flash: { enabled: boolean; perDay: number };
	overcharge: SurgeKindSettings;
	/** Weight of each UTC hour, Monday to Friday (24 numbers). */
	weekdayWeights: number[];
	/** Weight of each UTC hour on Saturday and Sunday (24 numbers). */
	weekendWeights: number[];
}

export interface SurgeOverrides {
	/** Ids an admin cancelled. */
	cancelled: readonly string[];
	/** Flash Rushes and admin starts. */
	extra: readonly Surge[];
}

export const SURGE_LABELS: Record<SurgeKind, string> = {
	double_xp: "Double XP Rush",
	overcharge: "Overcharge Storm",
};

/** Minutes between the end of one event and the start of the next. */
export const SURGE_GAP_MINUTES = 30;
/** Notice before a Flash Rush or an admin start, for chat, bells and Discord. */
export const SURGE_NOTICE_MINUTES = 10;
/** Seconds of clock difference a game server's report may have. */
export const SURGE_CLOCK_SKEW_SECONDS = 30;
/** An hour with at least this weight is a quiet hour. */
export const SURGE_QUIET_WEIGHT = 2;
/** Of each day's events, this share at least starts in a quiet hour. */
export const SURGE_QUIET_SHARE: Record<SurgeKind, number> = {
	double_xp: 5 / 8,
	overcharge: 3 / 4,
};
/** Most XP one merc can be paid from one event, all servers together. */
export const SURGE_BONUS_CAP: Record<SurgeKind, number> = {
	double_xp: 3000,
	overcharge: 10_000,
};
/** Flash Rush: fewer than `players` on the whole network for `quietMinutes`,
 *  and nothing due in the next `clearMinutes`. */
export const SURGE_FLASH_RULES = {
	clearMinutes: 60,
	players: 4,
	quietMinutes: 30,
} as const;
export const SURGE_LIMITS = {
	double_xp: { minutes: [1, 30], perDay: [0, 24] },
	flashPerDay: [0, 4],
	overcharge: { minutes: [1, 60], perDay: [0, 12] },
	weight: [0, 100],
} as const;

/** What each event does, as the game servers read it. */
export const SURGE_EFFECTS = {
	double_xp: {
		/** Extra XP on the raw credits, in percent: one more 1x. */
		xpBonusPercent: 100,
	},
	overcharge: {
		chargeRateCapPerMille: 600,
		/** Charged robots per thousand, times this, at most the cap. */
		chargeRateTimes: 3,
		/** Extra XP on a charged robot's bounty, in percent: 1.5x. */
		killXpBonusPercent: 50,
		/** Storms are for Expeditions only. */
		modes: ["expedition"],
		/** Overcharged, Australium, Cursed, in percent. */
		shares: [70, 22, 8],
	},
} as const;

function weights(
	heavy: number,
	medium: number,
	other: number,
	weekday: boolean
): number[] {
	return Array.from({ length: 24 }, (_, hour) => {
		if (hour >= 6 && hour < 14) {
			return heavy;
		}
		if (weekday && hour >= 15 && hour < 21) {
			return medium;
		}
		return other;
	});
}

/** Chicago midnight to 8am (06:00 to 14:00 UTC) heavy, and 15:00 to 21:00 UTC
 *  on weekdays medium (school and work hours). */
export const DEFAULT_SURGE_CONFIG: SurgeConfig = {
	double_xp: { enabled: true, minutes: 5, perDay: 8 },
	flash: { enabled: true, perDay: 2 },
	overcharge: { enabled: true, minutes: 15, perDay: 4 },
	weekdayWeights: weights(6, 3, 1, true),
	weekendWeights: weights(6, 3, 1, false),
};

function wholeIn(
	value: unknown,
	[min, max]: readonly [number, number]
): number | null {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		value >= min &&
		value <= max
		? value
		: null;
}

/** A broken admin edit, named; null when it is fine. */
export function surgeConfigProblem(value: unknown): string | null {
	if (!isRecord(value)) {
		return "Surge settings must be an object";
	}
	for (const kind of SURGE_KINDS) {
		const entry = value[kind];
		const label = SURGE_LABELS[kind];
		if (!isRecord(entry) || typeof entry.enabled !== "boolean") {
			return `${label} needs an on or off`;
		}
		if (wholeIn(entry.perDay, SURGE_LIMITS[kind].perDay) === null) {
			return `${label}: ${SURGE_LIMITS[kind].perDay[0]} to ${SURGE_LIMITS[kind].perDay[1]} a day`;
		}
		if (wholeIn(entry.minutes, SURGE_LIMITS[kind].minutes) === null) {
			return `${label}: ${SURGE_LIMITS[kind].minutes[0]} to ${SURGE_LIMITS[kind].minutes[1]} minutes`;
		}
	}
	for (const key of ["weekdayWeights", "weekendWeights"] as const) {
		const table = value[key];
		if (
			!(Array.isArray(table) && table.length === 24) ||
			table.some((weight) => wholeIn(weight, SURGE_LIMITS.weight) === null)
		) {
			return "Each hour table needs 24 whole weights from 0 to 100";
		}
		if (!table.some((weight) => weight > 0)) {
			return "Each hour table needs at least one hour above 0";
		}
	}
	const flash = value.flash;
	if (
		!isRecord(flash) ||
		typeof flash.enabled !== "boolean" ||
		wholeIn(flash.perDay, SURGE_LIMITS.flashPerDay) === null
	) {
		return "Flash Rush needs an on or off and 0 to 4 a day";
	}
	return null;
}

/** A stored config, or the default where it is missing or broken. */
export function normalizeSurgeConfig(value: unknown): SurgeConfig {
	if (!isRecord(value)) {
		return DEFAULT_SURGE_CONFIG;
	}
	const merged = {
		...DEFAULT_SURGE_CONFIG,
		...value,
		double_xp: {
			...DEFAULT_SURGE_CONFIG.double_xp,
			...(isRecord(value.double_xp) ? value.double_xp : {}),
		},
		flash: {
			...DEFAULT_SURGE_CONFIG.flash,
			...(isRecord(value.flash) ? value.flash : {}),
		},
		overcharge: {
			...DEFAULT_SURGE_CONFIG.overcharge,
			...(isRecord(value.overcharge) ? value.overcharge : {}),
		},
	};
	if (surgeConfigProblem(merged) !== null) {
		return DEFAULT_SURGE_CONFIG;
	}
	const fine = merged as unknown as SurgeConfig;
	return {
		double_xp: {
			enabled: fine.double_xp.enabled,
			minutes: fine.double_xp.minutes,
			perDay: fine.double_xp.perDay,
		},
		flash: { enabled: fine.flash.enabled, perDay: fine.flash.perDay },
		overcharge: {
			enabled: fine.overcharge.enabled,
			minutes: fine.overcharge.minutes,
			perDay: fine.overcharge.perDay,
		},
		weekdayWeights: [...fine.weekdayWeights],
		weekendWeights: [...fine.weekendWeights],
	};
}
