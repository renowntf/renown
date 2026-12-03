// Leaderboards by player region: groups of countries (country-boards.ts).
// A merc's region comes from the country they show, so the same privacy rule
// holds: a hidden or unknown country means no region, and the merc is left
// out of every region view. These are where players are, not where servers
// are: the matchmaking regions (`SERVER_REGIONS` in regions.ts) are separate.
// Every board takes the region filter and the Regions ranking the same way it
// takes the country filter and the Nations ranking.
// Keep this file the same in both worktrees.

import {
	COUNTRY_CODES,
	countryCodeOf,
	NATION_MIN_MERCS,
	NATION_TOP_MERCS,
	type NationCandidate,
	type NationScoreRule,
	type NationTopMerc,
} from "./country-boards";
import { positiveWhole } from "./lib/numbers";

export const PLAYER_REGION_IDS = [
	"sea",
	"east-asia",
	"south-asia",
	"oceania",
	"europe",
	"north-america",
	"south-america",
	"mena",
	"africa",
] as const;

export type PlayerRegionId = (typeof PLAYER_REGION_IDS)[number];

export interface PlayerRegion {
	/** Every country code of the region. */
	countries: readonly string[];
	id: PlayerRegionId;
	name: string;
	/** The short tag shown on tight boards. */
	short: string;
}

// Every ISO 3166-1 alpha-2 code of COUNTRY_NAMES sits in exactly one region.
// Territories go with the region they sit in. Central Asia and the Caucasus
// go with Europe, where their players mostly play (next to Russia).
const REGION_COUNTRIES: Readonly<Record<PlayerRegionId, string>> = {
	sea: "BN KH ID LA MY MM PH SG TH TL VN",
	"east-asia": "CN HK JP KP KR MN MO TW",
	"south-asia": "AF BD BT IN IO LK MV NP PK",
	oceania:
		"AQ AS AU CC CK CX FJ FM GU HM KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS",
	europe:
		"AD AL AM AT AX AZ BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GE GG GI GR HR HU IE IM IS IT JE " +
		"KG KZ LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM TJ TM TR UA UZ VA",
	"north-america":
		"AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA " +
		"PM PR SV SX TC TT US VC VG VI",
	"south-america": "AR BO BR CL CO EC FK GF GS GY PE PY SR UY VE",
	mena: "AE BH DZ EG EH IL IQ IR JO KW LB LY MA OM PS QA SA SY TN YE",
	africa:
		"AO BF BI BJ BV BW CD CF CG CI CM CV DJ ER ET GA GH GM GN GQ GW KE KM LR LS MG ML MR MU MW MZ " +
		"NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TF TG TZ UG YT ZA ZM ZW",
};

const REGION_NAMES: Readonly<
	Record<PlayerRegionId, readonly [string, string]>
> = {
	sea: ["Southeast Asia", "SEA"],
	"east-asia": ["East Asia", "EA"],
	"south-asia": ["South Asia", "SAS"],
	oceania: ["Oceania", "OCE"],
	europe: ["Europe", "EU"],
	"north-america": ["North America", "NA"],
	"south-america": ["South America", "SAM"],
	mena: ["Middle East and North Africa", "MENA"],
	africa: ["Sub-Saharan Africa", "AF"],
};

/** Every player region, in board order. */
export const PLAYER_REGIONS: readonly PlayerRegion[] = PLAYER_REGION_IDS.map(
	(id) => ({
		countries: REGION_COUNTRIES[id].split(" "),
		id,
		name: REGION_NAMES[id][0],
		short: REGION_NAMES[id][1],
	})
);

const REGION_OF_COUNTRY: ReadonlyMap<string, PlayerRegionId> = new Map(
	PLAYER_REGIONS.flatMap((region) =>
		region.countries.map((code) => [code, region.id] as const)
	)
);

export function isPlayerRegionId(value: unknown): value is PlayerRegionId {
	return (
		typeof value === "string" &&
		(PLAYER_REGION_IDS as readonly string[]).includes(value)
	);
}

/** The region of a country code, or null for a hidden, unknown or bad code. */
export function playerRegionOf(country: unknown): PlayerRegionId | null {
	const code = countryCodeOf(country);
	return code ? (REGION_OF_COUNTRY.get(code) ?? null) : null;
}

export function playerRegion(id: PlayerRegionId): PlayerRegion {
	return PLAYER_REGIONS.find((region) => region.id === id) as PlayerRegion;
}

export function playerRegionName(id: string): string {
	return isPlayerRegionId(id) ? REGION_NAMES[id][0] : id;
}

/** The country codes of one region; empty for an unknown id. */
export function playerRegionCountries(id: unknown): readonly string[] {
	return isPlayerRegionId(id) ? playerRegion(id).countries : [];
}

/** Codes no region holds, or that two regions hold. Empty when the map is whole. */
export function regionMapProblems(): string[] {
	const seen = new Map<string, number>();
	for (const region of PLAYER_REGIONS) {
		for (const code of region.countries) {
			seen.set(code, (seen.get(code) ?? 0) + 1);
		}
	}
	const problems = COUNTRY_CODES.filter((code) => seen.get(code) !== 1);
	for (const code of seen.keys()) {
		if (!COUNTRY_CODES.includes(code)) {
			problems.push(code);
		}
	}
	return problems;
}

// Filtering a board.

/** Every entry with its region, from the country it already carries. */
export function withPlayerRegions<T extends { country?: string | null }>(
	entries: readonly T[]
): (T & { region: PlayerRegionId | null })[] {
	return entries.map((entry) => ({
		...entry,
		region: playerRegionOf(entry.country),
	}));
}

/** The entries of one region, ranked again from 1 in the same order. */
export function onlyRegion<T extends { country?: string | null; rank: number }>(
	entries: readonly T[],
	region: string
): T[] {
	return entries
		.filter((entry) => playerRegionOf(entry.country) === region)
		.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

// The Regions board.

export interface RegionRow {
	/** How many countries its counted mercs come from. */
	countries: number;
	/** Mercs of this region on the board. */
	mercs: number;
	name: string;
	rank: number;
	region: PlayerRegionId;
	/** The sum of the best `NATION_TOP_MERCS` mercs' scores. */
	score: number;
	short: string;
	top: NationTopMerc;
}

export interface RegionsAnswer {
	minMercs: number;
	regions: RegionRow[];
	scope: string;
	scoreRule: NationScoreRule;
	topMercs: number;
}

/**
 * Regions ranked like Nations (rankNations): a merc counts once at their best
 * score, the region scores the sum of its best `topMercs` mercs, and needs
 * `minMercs` mercs. Mercs with no region, a hidden country or no score are
 * left out. Ties go to more mercs, then the board order of the regions.
 */
export function rankRegions(
	candidates: readonly NationCandidate[],
	options: { minMercs?: number; topMercs?: number } = {}
): RegionRow[] {
	const minMercs = options.minMercs ?? NATION_MIN_MERCS;
	const topMercs = options.topMercs ?? NATION_TOP_MERCS;
	const best = new Map<string, NationCandidate>();
	for (const candidate of candidates) {
		if (!playerRegionOf(candidate.country) || !(candidate.score > 0)) {
			continue;
		}
		const held = best.get(candidate.steamId);
		if (!held || candidate.score > held.score) {
			best.set(candidate.steamId, candidate);
		}
	}
	const byRegion = new Map<PlayerRegionId, NationCandidate[]>();
	for (const candidate of best.values()) {
		const id = playerRegionOf(candidate.country) as PlayerRegionId;
		byRegion.set(id, [...(byRegion.get(id) ?? []), candidate]);
	}
	const rows: Omit<RegionRow, "rank">[] = [];
	for (const [region, list] of byRegion) {
		if (list.length < minMercs) {
			continue;
		}
		list.sort(
			(a, b) => b.score - a.score || a.steamId.localeCompare(b.steamId)
		);
		const counted = list.slice(0, topMercs);
		const leader = list[0] as NationCandidate;
		rows.push({
			countries: new Set(counted.map((merc) => merc.country)).size,
			mercs: list.length,
			name: REGION_NAMES[region][0],
			region,
			score: counted.reduce((sum, merc) => sum + merc.score, 0),
			short: REGION_NAMES[region][1],
			top: {
				displayName: leader.displayName,
				steamId: leader.steamId,
				unit: leader.unit,
				value: leader.value,
			},
		});
	}
	return rows
		.sort(
			(a, b) =>
				b.score - a.score ||
				b.mercs - a.mercs ||
				PLAYER_REGION_IDS.indexOf(a.region) -
					PLAYER_REGION_IDS.indexOf(b.region)
		)
		.map((row, index) => ({ ...row, rank: index + 1 }));
}

/** Reads a Regions answer back (the site); bad rows are dropped. */
export function parseRegions(value: unknown): RegionsAnswer | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	if (!Array.isArray(answer.regions)) {
		return null;
	}
	const rule = answer.scoreRule;
	const regions = answer.regions.flatMap((raw): RegionRow[] => {
		const row =
			typeof raw === "object" && raw !== null
				? (raw as Record<string, unknown>)
				: {};
		const top =
			typeof row.top === "object" && row.top !== null
				? (row.top as Record<string, unknown>)
				: {};
		const region = row.region;
		if (
			!isPlayerRegionId(region) ||
			typeof top.displayName !== "string" ||
			typeof top.steamId !== "string"
		) {
			return [];
		}
		return [
			{
				countries: positiveWhole(row.countries),
				mercs: positiveWhole(row.mercs),
				name: REGION_NAMES[region][0],
				rank: Math.max(1, positiveWhole(row.rank)),
				region,
				score: positiveWhole(row.score),
				short: REGION_NAMES[region][1],
				top: {
					displayName: top.displayName,
					steamId: top.steamId,
					unit: typeof top.unit === "string" ? top.unit : "",
					value:
						typeof top.value === "number" && Number.isFinite(top.value)
							? Math.max(0, top.value)
							: 0,
				},
			},
		];
	});
	return {
		minMercs: positiveWhole(answer.minMercs) || NATION_MIN_MERCS,
		regions,
		scope: typeof answer.scope === "string" ? answer.scope : "",
		scoreRule: rule === "pace" || rule === "points" ? rule : "value",
		topMercs: positiveWhole(answer.topMercs) || NATION_TOP_MERCS,
	};
}
