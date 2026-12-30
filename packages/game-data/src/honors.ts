// Honours: titles a merc holds for one day, like TF2's "Most Gifted" badge.
// After each UTC day the API looks at that day and hands each honour to the
// merc who did the most of its thing. Nothing here is sold, and nothing
// changes combat.
//
// Region Warlords: one per matchmaking region, held by whoever scored the
// most points on that region's servers. A day with too few mercs in a region
// beats nobody, so its Warlord stays, for `warlordKeepDays` at most.
//
// Perk: an honour adds a little to the XP its holder earns, never more than
// `xpCapPercent` in all. No race counts XP, so holding a title does not help
// win it again.
//
// Pure rules, shared by the API (honors-store.ts), which awards and answers
// GET /api/renown/honors, and the site. The game server gets the finished
// percent and title in its sync answer (honors.inc).

import { isoDay } from "./lib/calendar";
import { groupThousands, isRecord, positiveWhole } from "./lib/numbers";
import { parseIsoDay } from "./lib/utc-days";
import { SERVER_REGIONS, type ServerRegionId } from "./regions";

export const HONORS_PATH = "/api/renown/honors";

const DAY_MS = 86_400_000;

/**
 * The one colour every honour is shown in, in chat and on the site: TF2's
 * Self-Made green. The same for every honour, so they read as one family.
 */
export const HONOR_COLOR = "#70B04A";

/** Wait after midnight UTC, so the day's last reports are in. */
export const HONOR_SETTLE_DELAY_MS = 10 * 60_000;
/** Most past days one catch-up settles, after the API was down. */
export const HONOR_CATCH_UP_DAYS = 7;

/** The numbers Admin can change (the `honors` tunables). */
export interface HonorRules {
	enabled: boolean;
	/** Fewest mercs in the day, or in the region's day, for a title. */
	minMercs: number;
	/** Days a Warlord stays with nobody to beat them. */
	warlordKeepDays: number;
	warlordXpPercent: number;
	xpCapPercent: number;
	xpPercent: number;
}

export const HONOR_RULES: HonorRules = {
	enabled: true,
	minMercs: 6,
	warlordKeepDays: 7,
	warlordXpPercent: 10,
	xpCapPercent: 15,
	xpPercent: 5,
};

/** What an honour counts, from the day's runs and birthday cake. */
export type HonorStat =
	| "points"
	| "robots"
	| "giants"
	| "tanks"
	| "healing"
	| "credits"
	| "expeditionWaves"
	| "gifts";

export interface HonorDefinition {
	id: string;
	/** What the number means: "robots destroyed". */
	measure: string;
	/** Set for a Warlord: only runs on this region's servers count. */
	region: ServerRegionId | null;
	stat: HonorStat;
	/** The title as worn. */
	title: string;
}

const WARLORD_NAMES: Readonly<Record<ServerRegionId, string>> = {
	"ap-southeast": "Asia",
	"eu-central": "Europe",
	"us-east": "East Coast",
	"us-west": "West Coast",
};

/** One Warlord per matchmaking region, in the site's region order. */
export const WARLORDS: readonly HonorDefinition[] = SERVER_REGIONS.map(
	(region) => ({
		id: `warlord-${region.id}`,
		measure: "points",
		region: region.id,
		stat: "points" as const,
		title: `${WARLORD_NAMES[region.id]} Warlord`,
	})
);

function daily(
	id: string,
	title: string,
	stat: HonorStat,
	measure: string
): HonorDefinition {
	return { id, measure, region: null, stat, title };
}

/** Every honour: the Warlords first, then the daily honours. */
export const HONORS: readonly HonorDefinition[] = [
	...WARLORDS,
	daily("scrap-king", "Scrap King", "robots", "robots destroyed"),
	daily("giant-killer", "Giant Killer", "giants", "giants destroyed"),
	daily("tank-breaker", "Tank Breaker", "tanks", "Tanks destroyed"),
	daily("guardian-angel", "Guardian Angel", "healing", "health healed"),
	daily("moneybags", "Moneybags", "credits", "credits collected"),
	daily(
		"last-mann-standing",
		"Last Mann Standing",
		"expeditionWaves",
		"waves cleared in one Expedition"
	),
	daily("most-gifted", "Most Gifted", "gifts", "birthday gifts given"),
];

export function honorById(id: string): HonorDefinition | undefined {
	return HONORS.find((honor) => honor.id === id);
}

export type HonorCounts = Partial<Record<HonorStat, number>>;

/** One merc's part in one run of the day, or their gifts of the day. */
export interface HonorEntry {
	/** When it was reported, in ms: who got there first wins a tie. */
	at: number;
	counts: HonorCounts;
	displayName: string;
	/** The region of the run's server, null when the server does not say. */
	region: ServerRegionId | null;
	steamId: string;
}

/** One honour and who holds it. */
export interface HonorHolder {
	displayName: string;
	honorId: string;
	steamId: string;
	/** The winning number. */
	value: number;
	/** The UTC day it was won on, "2026-12-29". */
	wonOn: string;
}

interface Tally {
	at: number;
	displayName: string;
	steamId: string;
	value: number;
}

/** Each merc's number for one stat: a best run, or the sum of the day. */
function tally(entries: readonly HonorEntry[], stat: HonorStat): Tally[] {
	const mercs = new Map<string, Tally>();
	for (const entry of entries) {
		const value = positiveWhole(entry.counts[stat]);
		if (value === 0) {
			continue;
		}
		const merc = mercs.get(entry.steamId);
		if (!merc) {
			const { at, displayName, steamId } = entry;
			mercs.set(steamId, { at, displayName, steamId, value });
			continue;
		}
		merc.displayName = entry.displayName || merc.displayName;
		if (stat !== "expeditionWaves") {
			merc.value += value;
			merc.at = Math.max(merc.at, entry.at);
		} else if (value > merc.value) {
			merc.value = value;
			merc.at = entry.at;
		}
	}
	return [...mercs.values()];
}

/** The most wins; then the holder, who was not beaten; then the first. */
function winner(tallies: readonly Tally[], holder: string | undefined) {
	const holds = (merc: Tally) => (merc.steamId === holder ? 0 : 1);
	return [...tallies].sort(
		(a, b) =>
			b.value - a.value ||
			holds(a) - holds(b) ||
			a.at - b.at ||
			a.steamId.localeCompare(b.steamId)
	)[0];
}

/** Whole UTC days from one "YYYY-MM-DD" to another. */
function daysBetween(from: string, to: string): number {
	const start = parseIsoDay(from);
	const end = parseIsoDay(to);
	return start && end
		? Math.round((end.getTime() - start.getTime()) / DAY_MS)
		: Number.POSITIVE_INFINITY;
}

/**
 * Who holds each honour after `day`, in catalog order. `previous` is who held
 * them before. The same input always gives the same holders.
 */
export function awardHonors(
	day: string,
	entries: readonly HonorEntry[],
	previous: readonly HonorHolder[],
	rules: Pick<HonorRules, "minMercs" | "warlordKeepDays">
): HonorHolder[] {
	const sorted = [...entries].sort((a, b) => a.at - b.at);
	return HONORS.flatMap((honor) => {
		const before = previous.find((holder) => holder.honorId === honor.id);
		const field = honor.region
			? sorted.filter((entry) => entry.region === honor.region)
			: sorted;
		const mercs = new Set(field.map((entry) => entry.steamId)).size;
		const best =
			mercs >= Math.max(1, rules.minMercs)
				? winner(tally(field, honor.stat), before?.steamId)
				: undefined;
		if (best) {
			const { displayName, steamId, value } = best;
			return [
				{ displayName, honorId: honor.id, steamId, value, wonOn: day },
			];
		}
		// Nobody beat the Warlord: they stay, for a while.
		return honor.region &&
			before &&
			daysBetween(before.wonOn, day) <= rules.warlordKeepDays
			? [before]
			: [];
	});
}

/** The UTC day that ended last, once its reports are in. */
export function lastHonorDay(now: Date | number): string {
	return isoDay(Number(now) - HONOR_SETTLE_DELAY_MS - DAY_MS);
}

/**
 * The days still to settle, oldest first: only the last one the first time,
 * and at most HONOR_CATCH_UP_DAYS after the API was down.
 */
export function honorDaysToSettle(
	settled: string | null,
	now: Date | number
): string[] {
	const last = lastHonorDay(now);
	const missing = settled === null ? 1 : daysBetween(settled, last);
	const days = Math.min(
		HONOR_CATCH_UP_DAYS,
		Number.isFinite(missing) ? missing : 1
	);
	const end = Date.parse(`${last}T00:00:00Z`);
	return Array.from({ length: Math.max(0, days) }, (_, index) =>
		isoDay(end - (days - 1 - index) * DAY_MS)
	);
}

/** Start and end of a "YYYY-MM-DD" UTC day. */
export function honorDayRange(day: string): { end: Date; start: Date } {
	const start = new Date(`${day}T00:00:00Z`);
	return { end: new Date(start.getTime() + DAY_MS), start };
}

/** The honours one merc holds, in catalog order: the first one is worn. */
export function honorsHeldBy(
	holders: readonly HonorHolder[],
	steamId: string
): readonly HonorDefinition[] {
	const held = new Set(
		holders
			.filter((holder) => holder.steamId === steamId)
			.map((holder) => holder.honorId)
	);
	return HONORS.filter((honor) => held.has(honor.id));
}

/** The extra XP, in percent, these honours add together. */
export function honorXpPercent(
	honors: readonly HonorDefinition[],
	rules: Pick<HonorRules, "warlordXpPercent" | "xpCapPercent" | "xpPercent">
): number {
	const total = honors.reduce(
		(sum, honor) =>
			sum + (honor.region ? rules.warlordXpPercent : rules.xpPercent),
		0
	);
	return Math.max(0, Math.min(rules.xpCapPercent, total));
}

/** The answer of GET /api/renown/honors. */
export interface HonorsAnswer {
	/** The UTC day these holders were settled for, null before the first. */
	day: string | null;
	/** When the next holders are named. */
	endsAt: string | null;
	/** Honours that nobody holds are left out. */
	holders: readonly HonorHolder[];
	warlordXpPercent: number;
	xpCapPercent: number;
	xpPercent: number;
}

function parseHolder(raw: unknown): HonorHolder[] {
	if (
		!isRecord(raw) ||
		typeof raw.honorId !== "string" ||
		!honorById(raw.honorId) ||
		typeof raw.steamId !== "string" ||
		typeof raw.displayName !== "string" ||
		typeof raw.wonOn !== "string"
	) {
		return [];
	}
	const value = positiveWhole(raw.value);
	return value > 0
		? [
				{
					displayName: raw.displayName,
					honorId: raw.honorId,
					steamId: raw.steamId,
					value,
					wonOn: raw.wonOn,
				},
			]
		: [];
}

/** The API's answer, or null when it is not one. A holder that is not one is
 *  left out. */
export function parseHonors(value: unknown): HonorsAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.holders))) {
		return null;
	}
	return {
		day: typeof value.day === "string" ? value.day : null,
		endsAt: typeof value.endsAt === "string" ? value.endsAt : null,
		holders: value.holders.flatMap(parseHolder),
		warlordXpPercent: positiveWhole(value.warlordXpPercent),
		xpCapPercent: positiveWhole(value.xpCapPercent),
		xpPercent: positiveWhole(value.xpPercent),
	};
}

/** The winning number for people: "412 robots destroyed". */
export function formatHonorValue(
	honor: HonorDefinition,
	value: number
): string {
	return `${groupThousands(value)} ${honor.measure}`;
}
