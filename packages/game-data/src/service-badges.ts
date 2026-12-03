// Years of service: a badge for every year a merc has been with Renown, in
// the spirit of Steam's Years of Service badge, struck as a Mann Co. service
// medal. The clock starts on the merc's first day with Renown: the day they
// enlisted, or their first record if they played before enlisting existed.
//
// Nothing here is earned by playing more, so a year badge is worth no
// Collector points. It only says how long you have stood with the team.
//
// This file imports nothing, so the server and the site use the same copy.

export type ServiceMetal = "bronze" | "silver" | "australium";

export interface ServiceYearBadge {
	/** "Two Year Club". */
	name: string;
	/** The metal the medal is struck in. */
	metal: ServiceMetal;
	/** A laurel round the medal, every fifth year. */
	laurel: boolean;
	years: number;
}

/** Years shown as their own mounts in the Collector's Book. Later years still
 *  count, and the Book adds a mount when a merc gets there. */
export const SERVICE_BADGE_YEARS = [1, 2, 3, 4, 5] as const;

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

const DAY = 86_400_000;

/** The badge for a number of years, from 1. */
export function serviceBadge(years: number): ServiceYearBadge {
	const count = Math.max(1, Math.floor(years));
	const word = NUMBER_WORDS[count] ?? String(count);
	let metal: ServiceMetal = "australium";
	if (count === 1) {
		metal = "bronze";
	} else if (count === 2) {
		metal = "silver";
	}
	return {
		laurel: count % 5 === 0,
		metal,
		name: `${word} Year Club`,
		years: count,
	};
}

export interface ServiceRecord {
	/** The badge held now, or null in the first year. */
	badge: ServiceYearBadge | null;
	/** Whole days with Renown. */
	days: number;
	/** Days until the next badge. */
	daysToNext: number;
	/** The next badge. */
	next: ServiceYearBadge;
	/** When the next badge is struck, as an ISO date. */
	nextAt: string;
	/** The first day, as an ISO date. */
	since: string;
	/** Whole years with Renown. */
	years: number;
}

/**
 * How long a merc has served, from their first day. Null when the date is
 * missing, unreadable or in the future. Years are calendar years: a merc
 * who joined on 29 Feb gets the badge on 1 Mar in a year with no 29 Feb.
 */
export function serviceRecord(
	since: string | null | undefined,
	now: Date = new Date()
): ServiceRecord | null {
	if (!since) {
		return null;
	}
	const start = new Date(since);
	if (Number.isNaN(start.getTime()) || start.getTime() > now.getTime()) {
		return null;
	}
	const anniversary = (years: number) => {
		const at = new Date(start);
		at.setUTCFullYear(start.getUTCFullYear() + years);
		return at;
	};
	let years = now.getUTCFullYear() - start.getUTCFullYear();
	if (anniversary(years).getTime() > now.getTime()) {
		years -= 1;
	}
	years = Math.max(0, years);
	const nextAt = anniversary(years + 1);
	return {
		badge: years >= 1 ? serviceBadge(years) : null,
		days: Math.floor((now.getTime() - start.getTime()) / DAY),
		daysToNext: Math.max(
			0,
			Math.ceil((nextAt.getTime() - now.getTime()) / DAY)
		),
		next: serviceBadge(years + 1),
		nextAt: nextAt.toISOString(),
		since: start.toISOString(),
		years,
	};
}
