// The MvM stats screens, as plain data (game-data mvm-stats.ts): one cell
// per stat with its full number, its short form and its unit, grouped like
// the catalog. My stats, the public player shelf, All mercs and the run
// report all read these.

import type {
	CatalogStatKey,
	PlayerRegionId,
	RunScoreboard,
	SeasonConfig,
	StatDefinition,
	StatGroupId,
	StatScope,
} from "@renown/game-data";
import {
	automatedSeasonId,
	COMMUNITY_STAT_KEYS,
	formatStatFull,
	formatStatShort,
	isCatalogStatKey,
	isUncountedClassStat,
	STAT_CATALOG,
	STAT_GROUPS,
	STAT_SCOPES,
	seasonKeyLabel,
	statDefinition,
	statShownValue,
} from "@renown/game-data";

/** One stat as shown. */
export interface StatCell {
	/** Every digit: "140,278,020,214". */
	full: string;
	id: CatalogStatKey;
	label: string;
	/** "140.3B" when the number is big enough to need it; null otherwise. */
	short: string | null;
	/** What counts it, for a tooltip. */
	source: string;
	unit: string;
	zero: boolean;
}

export interface StatSection {
	cells: StatCell[];
	id: StatGroupId;
	label: string;
}

/** Below this the full number reads fine on its own. */
const SHORT_FROM = 10_000;

/** A stored value as the screen shows it: hours for time, the count else. */
export function shownNumbers(
	id: string,
	stored: unknown
): { full: string; short: string | null; value: number } {
	const value = statShownValue(id, stored);
	return {
		full: formatStatFull(value),
		short: value >= SHORT_FROM ? formatStatShort(value) : null,
		value,
	};
}

export function statCell(entry: StatDefinition, stored: unknown): StatCell {
	const shown = shownNumbers(entry.id, stored);
	return {
		full: shown.full,
		id: entry.id,
		label: entry.label,
		short: shown.short,
		source: entry.source,
		unit: entry.unit,
		zero: shown.value === 0,
	};
}

/**
 * The stats in `keys` (every catalog stat by default) grouped Combat to
 * Survival, in catalog order. A key with no value counts as 0. Groups with
 * nothing in them are left out, and so is a class's own stat (robots milked)
 * while it is 0: few mercs have all of them.
 */
export function statSections(
	values: Readonly<Record<string, unknown>>,
	keys: readonly string[] = STAT_CATALOG.map((entry) => entry.id)
): StatSection[] {
	const wanted = new Set(keys);
	return STAT_GROUPS.flatMap((group) => {
		const cells = STAT_CATALOG.filter(
			(entry) =>
				entry.group === group.id &&
				wanted.has(entry.id) &&
				!isUncountedClassStat(entry.id, values[entry.id])
		).map((entry) => statCell(entry, values[entry.id]));
		return cells.length > 0
			? [{ cells, id: group.id, label: group.label }]
			: [];
	});
}

/** All mercs: only the stats that add up (a best does not). */
export function communitySections(
	totals: Readonly<Record<string, unknown>>
): StatSection[] {
	return statSections(totals, COMMUNITY_STAT_KEYS);
}

/** A run's scoreboard: only the stats the run reported, grouped. */
export function scoreboardSections(
	scoreboard: RunScoreboard | undefined
): StatSection[] {
	if (!scoreboard) {
		return [];
	}
	return statSections(scoreboard, Object.keys(scoreboard));
}

/** How many stats in the sections are above zero. */
export function countedStats(sections: readonly StatSection[]): number {
	return sections.reduce(
		(sum, section) => sum + section.cells.filter((cell) => !cell.zero).length,
		0
	);
}

/** The scopes (Career, Season) with at least one counted stat: the rows of
 *  an MvM stat sheet (board kind mvmStats). */
export function scopesWithRows(
	totals: Readonly<Record<StatScope, Readonly<Record<string, unknown>>>>,
	sections: (
		values: Readonly<Record<string, unknown>>
	) => StatSection[] = statSections
): StatScope[] {
	return STAT_SCOPES.filter(
		(scope) => countedStats(sections(totals[scope])) > 0
	);
}

export const STAT_SCOPE_LABELS: Readonly<Record<StatScope, string>> = {
	career: "Career",
	season: "Season",
};

/**
 * The scope in words. The season scope reads the season's name from the
 * season config (seasonKeyLabel) when its number is known and named there,
 * and "Season" otherwise, never a number built here.
 */
export function scopeLabel(
	scope: StatScope,
	seasonNumber: number,
	season: Pick<SeasonConfig, "id" | "label">
): string {
	const named =
		scope === "season" && seasonNumber > 0
			? seasonKeyLabel(automatedSeasonId(seasonNumber), season)
			: null;
	return named ?? STAT_SCOPE_LABELS[scope];
}

/** The stat a board opens on. */
export const DEFAULT_BOARD_STAT: CatalogStatKey = "damage";

/** A stat id from an address or a picker, or the default board's. */
export function boardStatOf(value: unknown): CatalogStatKey {
	return isCatalogStatKey(value) ? value : DEFAULT_BOARD_STAT;
}

/** The board route's address. The country is the 2-letter code, or none;
 *  the region is a player region's id (region-boards.ts), or none. */
export function statBoardPath(
	stat: CatalogStatKey,
	scope: StatScope,
	country: string | null = null,
	region: PlayerRegionId | null = null
): string {
	const params = new URLSearchParams([
		["stat", stat],
		["scope", scope],
	]);
	if (country) {
		params.set("country", country);
	}
	if (region) {
		params.set("region", region);
	}
	return `/api/renown/stats/board?${params.toString()}`;
}

/** The stats whose board has rows in a scope: a counter some merc has
 *  added to (the community totals, one read). A best has no community
 *  total, so it is left out of the picker. */
export function statsWithRows(
	totals: Readonly<Record<string, number>>
): CatalogStatKey[] {
	return COMMUNITY_STAT_KEYS.filter((key) => (totals[key] ?? 0) > 0);
}

/** The stat picker: the given stats by group, for a select with optgroups;
 *  a group with none of them is left out. */
export function statPickerGroups(
	shown: readonly CatalogStatKey[] = STAT_CATALOG.map((entry) => entry.id)
): {
	id: StatGroupId;
	label: string;
	stats: { id: CatalogStatKey; label: string }[];
}[] {
	return STAT_GROUPS.map((group) => ({
		id: group.id,
		label: group.label,
		stats: STAT_CATALOG.filter(
			(entry) => entry.group === group.id && shown.includes(entry.id)
		).map((entry) => ({ id: entry.id, label: entry.label })),
	})).filter((group) => group.stats.length > 0);
}

/** A stat's label and unit, with a plain fallback for an unknown id. */
export function statHeading(id: string): { label: string; unit: string } {
	const entry = statDefinition(id);
	return entry
		? { label: entry.label, unit: entry.unit }
		: { label: id, unit: "" };
}
