// Honours: titles a merc holds for one day, like TF2's "Most Gifted" badge.
// Each day at the daily reset the API looks at the day before and hands each
// honour to the merc who did the most of its thing. The holder wears it as a
// chat title in game and next to their name on the site until the next
// reset, then it moves on. Nothing here is sold, and nothing changes combat.
//
// Region Warlords: one per matchmaking region, held by whoever earned the most
// XP on that region's servers the day before.
//
// Perk: while held, an honour boosts the XP its holder earns (HONOR_XP_BOOST
// for a daily honour, WARLORD_XP_BOOST for a Warlord), capped at
// HONOR_XP_BOOST_CAP however many are held. The races count XP before any
// boost, so holding a title does not help win it again.
//
// This file only needs the region list (regions.ts, which imports nothing),
// so the API, the plugin's sync and the site keep the same copy. The API
// answers GET /api/renown/honors with `HonorsAnswer`.

import { SERVER_REGIONS, type ServerRegionId } from "./regions";

/** Hours an honour is held: one day, from one daily reset to the next. */
export const HONOR_HOLD_HOURS = 24;

/**
 * The one colour every honour is shown in, in chat and on the site: TF2's
 * Self-Made green, the colour of an item nobody else can have. Kept the same
 * for every honour so they read as one family.
 */
export const HONOR_COLOR = "#70B04A";

/** Extra XP, in percent, while holding a daily honour. */
export const HONOR_XP_BOOST = 5;
/** Extra XP, in percent, while holding a region's Warlord title. */
export const WARLORD_XP_BOOST = 10;
/** The most extra XP honours can add together, in percent. */
export const HONOR_XP_BOOST_CAP = 20;

/** What an honour counts, from the day's runs on Renown servers. */
export type HonorStat =
	| "regionXp"
	| "robots"
	| "giants"
	| "tanks"
	| "revives"
	| "credits"
	| "deepestWave"
	| "fastestClear"
	| "recruits";

export interface HonorDefinition {
	id: string;
	/** "Most" wins, except `fastestClear`, where the lowest time wins. */
	best: "most" | "least";
	/** What the number means: "robots destroyed". */
	measure: string;
	/** Set for a Warlord: only runs on this region's servers count. */
	region: ServerRegionId | null;
	stat: HonorStat;
	/** The title as worn: in chat "[Scrap King]", on the site a rosette. */
	title: string;
	/** Extra XP, in percent, while held. */
	xpBoost: number;
}

/** "East Coast" reads better on a title than "US East". */
const WARLORD_NAMES: Readonly<Record<ServerRegionId, string>> = {
	"ap-southeast": "Asia",
	"eu-central": "Europe",
	"us-east": "East Coast",
	"us-west": "West Coast",
};

/** One Warlord per matchmaking region, in the site's region order. */
export const WARLORDS: readonly HonorDefinition[] = SERVER_REGIONS.map(
	(region) => ({
		best: "most" as const,
		id: `warlord-${region.id}`,
		measure: "XP earned",
		region: region.id,
		stat: "regionXp" as const,
		title: `${WARLORD_NAMES[region.id]} Warlord`,
		xpBoost: WARLORD_XP_BOOST,
	})
);

const DAILY_HONORS: readonly Omit<HonorDefinition, "region" | "xpBoost">[] = [
	{
		best: "most",
		id: "scrap-king",
		measure: "robots destroyed",
		stat: "robots",
		title: "Scrap King",
	},
	{
		best: "most",
		id: "giant-killer",
		measure: "giants destroyed",
		stat: "giants",
		title: "Giant Killer",
	},
	{
		best: "most",
		id: "tank-breaker",
		measure: "Tanks destroyed",
		stat: "tanks",
		title: "Tank Breaker",
	},
	{
		best: "most",
		id: "guardian-angel",
		measure: "revives",
		stat: "revives",
		title: "Guardian Angel",
	},
	{
		best: "most",
		id: "moneybags",
		measure: "credits collected",
		stat: "credits",
		title: "Moneybags",
	},
	{
		best: "most",
		id: "last-mann-standing",
		measure: "deepest Expedition wave",
		stat: "deepestWave",
		title: "Last Mann Standing",
	},
	{
		best: "least",
		id: "quickdraw",
		measure: "fastest mission clear",
		stat: "fastestClear",
		title: "Quickdraw",
	},
	{
		best: "most",
		id: "talent-scout",
		measure: "friends recruited",
		stat: "recruits",
		title: "Talent Scout",
	},
];

/** Every honour: the Warlords first, then the daily honours. */
export const HONORS: readonly HonorDefinition[] = [
	...WARLORDS,
	...DAILY_HONORS.map((honor) => ({
		...honor,
		region: null,
		xpBoost: HONOR_XP_BOOST,
	})),
];

export function honorById(id: string): HonorDefinition | undefined {
	return HONORS.find((honor) => honor.id === id);
}

/** The chat title of an honour, as the plugin prints it before a name. */
export function honorChatTag(honor: HonorDefinition): string {
	return `[${honor.title}]`;
}

/** One honour and who holds it today. */
export interface HonorHolder {
	displayName: string;
	honorId: string;
	image: string | null;
	steamId: string;
	/** The winning number: a count, a wave, or seconds for `fastestClear`. */
	value: number;
}

/** The answer of GET /api/renown/honors. */
export interface HonorsAnswer {
	/** When these holders lose their honours (the next daily reset). */
	endsAt: string;
	/** Honours that nobody earned yesterday are left out. */
	holders: readonly HonorHolder[];
	/** When these holders took their honours. */
	startsAt: string;
}

/** Reads the API's answer; null when it is not an honours answer. Holders
 *  of unknown honours are dropped, so an older site ignores newer ones. */
export function parseHonors(value: unknown): HonorsAnswer | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const raw = value as Record<string, unknown>;
	if (
		typeof raw.startsAt !== "string" ||
		typeof raw.endsAt !== "string" ||
		!Array.isArray(raw.holders)
	) {
		return null;
	}
	const holders: HonorHolder[] = [];
	for (const entry of raw.holders) {
		if (!(entry && typeof entry === "object")) {
			continue;
		}
		const item = entry as Record<string, unknown>;
		if (
			typeof item.honorId !== "string" ||
			!honorById(item.honorId) ||
			typeof item.steamId !== "string" ||
			typeof item.displayName !== "string" ||
			typeof item.value !== "number" ||
			!Number.isFinite(item.value)
		) {
			continue;
		}
		holders.push({
			displayName: item.displayName,
			honorId: item.honorId,
			image: typeof item.image === "string" ? item.image : null,
			steamId: item.steamId,
			value: item.value,
		});
	}
	return { endsAt: raw.endsAt, holders, startsAt: raw.startsAt };
}

/** The honours one merc holds now, in catalog order. */
export function honorsHeldBy(
	answer: HonorsAnswer | null,
	steamId: string
): readonly HonorDefinition[] {
	if (!answer) {
		return [];
	}
	return HONORS.filter((honor) =>
		answer.holders.some(
			(holder) => holder.honorId === honor.id && holder.steamId === steamId
		)
	);
}

/**
 * The extra XP, in percent, a merc earns while holding their honours: the
 * sum of their boosts, never more than HONOR_XP_BOOST_CAP.
 */
export function honorXpBoost(
	answer: HonorsAnswer | null,
	steamId: string
): number {
	const total = honorsHeldBy(answer, steamId).reduce(
		(sum, honor) => sum + honor.xpBoost,
		0
	);
	return Math.min(HONOR_XP_BOOST_CAP, total);
}

/** The region label of a Warlord, "Europe"; null for a daily honour. */
export function honorRegionLabel(honor: HonorDefinition): string | null {
	return honor.region
		? (SERVER_REGIONS.find((region) => region.id === honor.region)?.label ??
				null)
		: null;
}

/** The winning number for people: "412 robots destroyed", "Wave 37",
 *  "Cleared in 18:05". */
export function formatHonorValue(
	honor: HonorDefinition,
	value: number
): string {
	const whole = Math.max(0, Math.round(value));
	if (honor.stat === "fastestClear") {
		const minutes = Math.floor(whole / 60);
		const seconds = String(whole % 60).padStart(2, "0");
		return `Cleared in ${minutes}:${seconds}`;
	}
	if (honor.stat === "regionXp") {
		return `${whole.toLocaleString("en-US")} XP earned`;
	}
	if (honor.stat === "deepestWave") {
		return `Wave ${whole}`;
	}
	return `${whole.toLocaleString("en-US")} ${honor.measure}`;
}
