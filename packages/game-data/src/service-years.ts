// Years of Service: club badges for how long a merc has served with Renown,
// the way Steam's Years of Service badge counts account age. Every full year
// since a merc's first day earns the next badge: One-Year Club, Two-Year
// Club and on. A badge is never lost, and each one pays XP once, on the
// anniversary or on the first sync after it.
//
// A merc's first day is the earliest of the days Renown has on record: the
// first time a game server reported them, their first run, and the day they
// enlisted on the waitlist. Dates are UTC days.

import { DAY_MS } from "./lib/calendar";

/** The XP each club badge pays, once. Earned only, never sold. */
export const SERVICE_BADGE_XP = 500;

/** The highest year with a badge of its own; later years keep counting. */
export const SERVICE_BADGE_MAX_YEARS = 25;

/** No record from before this day counts: it would be a broken date. */
const EARLIEST_SERVICE_DAY = "2010-01-01";

/** The metal of a badge's art, in the grades of TF2's coins and medals. */
export type ServiceBadgeMetal = "bronze" | "silver" | "gold" | "australium";

/** Where a merc's first day comes from. */
export type ServiceSource = "played" | "enlisted";

export interface ServiceBadge {
	/** "service-2", also the showcase key "service:2". */
	id: string;
	metal: ServiceBadgeMetal;
	/** "Two-Year Club". */
	name: string;
	/** The day it was earned: the anniversary, as an ISO date. */
	earnedOn: string;
	xp: number;
	years: number;
}

export interface ServiceStanding {
	/** The newest club badge, or null before the first anniversary. */
	badge: ServiceBadge | null;
	/** Every club badge earned, oldest first. */
	badges: ServiceBadge[];
	/** Whole days served, from the first day. */
	daysServed: number;
	/** Days until the next anniversary. 0 on the day itself. */
	daysToNext: number | null;
	/** True on an anniversary: the day a new badge is earned. */
	anniversaryToday: boolean;
	/** The next anniversary, as an ISO date. */
	nextAnniversary: string | null;
	/** The merc's first day, as an ISO date, or null with no record. */
	since: string | null;
	source: ServiceSource | null;
	years: number;
}

const NUMBER_WORDS = [
	"Zero",
	"One",
	"Two",
	"Three",
	"Four",
	"Five",
	"Six",
	"Seven",
	"Eight",
	"Nine",
	"Ten",
	"Eleven",
	"Twelve",
] as const;

function utcDay(date: Date): number {
	return Math.floor(date.getTime() / DAY_MS);
}

function isoDay(day: number): string {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The anniversary of `since` in `year`. A 29 February first day has its
 * anniversary on 28 February in other years, so it never comes late.
 */
function anniversaryDay(since: Date, year: number): number {
	const month = since.getUTCMonth();
	const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
	const day = Math.min(since.getUTCDate(), lastDay);
	return utcDay(new Date(Date.UTC(year, month, day)));
}

/** "Two-Year Club". Past twelve the number is written in digits: "13-Year Club". */
export function serviceBadgeName(years: number): string {
	const word = NUMBER_WORDS[years] ?? String(years);
	return `${word}-Year Club`;
}

/** The metal of a year's badge: bronze, silver, gold, then Australium from five. */
export function serviceBadgeMetal(years: number): ServiceBadgeMetal {
	if (years >= 5) {
		return "australium";
	}
	if (years >= 3) {
		return "gold";
	}
	return years === 2 ? "silver" : "bronze";
}

export function serviceBadgeId(years: number): string {
	return `service-${years}`;
}

/** The years of a "service-<years>" id, or null. */
export function parseServiceBadgeId(id: string): number | null {
	const match = /^service-([0-9]{1,3})$/.exec(id);
	if (!match) {
		return null;
	}
	const years = Number(match[1]);
	return years >= 1 && years <= SERVICE_BADGE_MAX_YEARS ? years : null;
}

function badgeFor(years: number, earnedOnDay: number): ServiceBadge {
	return {
		earnedOn: isoDay(earnedOnDay),
		id: serviceBadgeId(years),
		metal: serviceBadgeMetal(years),
		name: serviceBadgeName(years),
		xp: SERVICE_BADGE_XP,
		years,
	};
}

/** The earliest valid date of the candidates, with where it came from. */
export function serviceStart(
	candidates: readonly { at: Date | null | undefined; source: ServiceSource }[],
	now: Date
): { at: Date; source: ServiceSource } | null {
	const floor = Date.parse(`${EARLIEST_SERVICE_DAY}T00:00:00Z`);
	let best: { at: Date; source: ServiceSource } | null = null;
	for (const candidate of candidates) {
		const at = candidate.at;
		if (!(at instanceof Date) || Number.isNaN(at.getTime())) {
			continue;
		}
		if (at.getTime() < floor || at.getTime() > now.getTime()) {
			continue;
		}
		if (!best || at.getTime() < best.at.getTime()) {
			best = { at, source: candidate.source };
		}
	}
	return best;
}

/** A merc's years of service and club badges at `now`. */
export function serviceStanding(
	start: { at: Date; source: ServiceSource } | null,
	now: Date
): ServiceStanding {
	if (!start) {
		return {
			anniversaryToday: false,
			badge: null,
			badges: [],
			daysServed: 0,
			daysToNext: null,
			nextAnniversary: null,
			since: null,
			source: null,
			years: 0,
		};
	}
	const today = utcDay(now);
	const firstDay = utcDay(start.at);
	const firstYear = start.at.getUTCFullYear();
	let years = 0;
	const badges: ServiceBadge[] = [];
	for (let year = firstYear + 1; ; year++) {
		const day = anniversaryDay(start.at, year);
		if (day > today) {
			break;
		}
		years++;
		if (years <= SERVICE_BADGE_MAX_YEARS) {
			badges.push(badgeFor(years, day));
		}
	}
	const next = anniversaryDay(start.at, firstYear + years + 1);
	const newest = badges.at(-1) ?? null;
	return {
		anniversaryToday:
			newest !== null &&
			utcDay(new Date(`${newest.earnedOn}T00:00:00Z`)) === today,
		badge: newest,
		badges,
		daysServed: Math.max(0, today - firstDay),
		daysToNext: next - today,
		nextAnniversary: isoDay(next),
		since: isoDay(firstDay),
		source: start.source,
		years,
	};
}
