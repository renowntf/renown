// Class stats (issue #63): the two stats that tell each class's job in Mann
// vs. Machine, and where a merc stands in them among every merc. The numbers
// are MvM stats (mvm-stats.ts), so nothing here is counted a second time.

import { isClassStatKey } from "./class-stat-keys";
import { TF_CLASS_IDS, type TfClassId } from "./live-match";
import {
	type CatalogStatKey,
	type PlayerStatSheet,
	parsePlayerStatSheet,
	STAT_SCOPES,
	type StatScope,
	safeCount,
} from "./mvm-stats";

/** The stats of each class, the one it is known for first. */
export const CLASS_STATS: Readonly<
	Record<TfClassId, readonly CatalogStatKey[]>
> = {
	demoman: ["headsCollected", "stickybombKills"],
	engineer: ["buildingsBuilt", "sentryKills"],
	heavy: ["projectilesDestroyed", "minigunKills"],
	medic: ["uberchargesDeployed", "shieldDamageBlocked"],
	pyro: ["projectilesReflected", "robotsAirblasted"],
	scout: ["robotsMilked", "markedForDeath"],
	sniper: ["headshots", "robotsJarated"],
	soldier: ["bannersDeployed", "alliesBuffed"],
	spy: ["backstabs", "robotsSapped"],
};

/** Every stat a class shows, class by class. */
export const RANKED_CLASS_STATS: readonly CatalogStatKey[] =
	TF_CLASS_IDS.flatMap((classId) => CLASS_STATS[classId]);

/** A merc's place in one stat: `rank` 1 is the best of the `of` mercs who
 *  have the stat at all. */
export interface StatStanding {
	of: number;
	rank: number;
}

export type StatStandings = Partial<Record<CatalogStatKey, StatStanding>>;

/** One merc's class stats, as the ranks are worked out from. */
export interface ClassStatTotals {
	counts: Readonly<Record<string, number>>;
	steamId: string;
}

/**
 * Where a merc stands in each class stat, in the order of the stat boards
 * (rankStatBoard): the higher count first, the same count by Steam ID. Only
 * mercs with the stat count, and a stat the merc does not have is left out.
 * The merc's own row in `mercs` is skipped: `mine` is the newer read of it.
 */
export function classStatStandings(
	mercs: readonly ClassStatTotals[],
	mine: ClassStatTotals
): StatStandings {
	const standings: StatStandings = {};
	for (const stat of RANKED_CLASS_STATS) {
		const own = safeCount(mine.counts[stat]);
		if (own === 0) {
			continue;
		}
		let ahead = 0;
		let of = 1;
		for (const merc of mercs) {
			const count = merc.counts[stat] ?? 0;
			if (merc.steamId === mine.steamId || count <= 0) {
				continue;
			}
			of += 1;
			if (
				count > own ||
				(count === own && merc.steamId.localeCompare(mine.steamId) < 0)
			) {
				ahead += 1;
			}
		}
		standings[stat] = { of, rank: ahead + 1 };
	}
	return standings;
}

/** With fewer mercs than this a percentage says nothing the rank does not. */
export const TOP_PERCENT_FROM = 20;

/**
 * The "top 3%" of a standing: how much of the field is at this place or
 * above, rounded up, so nobody is shown a better share than they hold. Null
 * for a small field and for the lower half.
 */
export function topPercent({ of, rank }: StatStanding): number | null {
	if (of < TOP_PERCENT_FROM || rank < 1 || rank > of) {
		return null;
	}
	const percent = Math.max(1, Math.ceil((rank * 100) / of));
	return percent <= 50 ? percent : null;
}

/** GET /api/renown/stats/player/:steamId: the sheet with the class stat
 *  standings. An API from before them, or one that could not read them, sends
 *  none. */
export interface ClassStatSheet extends PlayerStatSheet {
	classRanks?: Record<StatScope, StatStandings>;
}

function parseStandings(value: unknown): StatStandings {
	const standings: StatStandings = {};
	if (typeof value !== "object" || value === null) {
		return standings;
	}
	const rows = value as Record<string, unknown>;
	for (const stat of RANKED_CLASS_STATS) {
		const row = rows[stat];
		if (typeof row !== "object" || row === null) {
			continue;
		}
		const { of, rank } = row as Record<string, unknown>;
		const standing = { of: safeCount(of), rank: safeCount(rank) };
		if (standing.rank >= 1 && standing.rank <= standing.of) {
			standings[stat] = standing;
		}
	}
	return standings;
}

export function parseClassStatSheet(value: unknown): ClassStatSheet | null {
	const sheet = parsePlayerStatSheet(value);
	if (!sheet) {
		return null;
	}
	const ranks = (value as Record<string, unknown>).classRanks;
	if (typeof ranks !== "object" || ranks === null) {
		return sheet;
	}
	const scoped = ranks as Record<string, unknown>;
	const [career, season] = STAT_SCOPES.map((scope) =>
		parseStandings(scoped[scope])
	);
	return {
		...sheet,
		classRanks: { career: career ?? {}, season: season ?? {} },
	};
}

/** One class's stats with a count, for the Records page. */
export interface ClassStatCard {
	classId: TfClassId;
	stats: {
		id: CatalogStatKey;
		standing: StatStanding | null;
		value: number;
	}[];
}

/** The classes a merc has a class stat of, in TF2's class order. A stat at 0
 *  and a class with none are left out. */
export function classStatCards(
	sheet: ClassStatSheet,
	scope: StatScope
): ClassStatCard[] {
	return TF_CLASS_IDS.flatMap((classId) => {
		const stats = CLASS_STATS[classId].flatMap((id) => {
			const value = safeCount(sheet[scope][id]);
			return value > 0
				? [{ id, standing: sheet.classRanks?.[scope][id] ?? null, value }]
				: [];
		});
		return stats.length > 0 ? [{ classId, stats }] : [];
	});
}

/** A class stat that is new: shown on a sheet only once it is counted. */
export function isUncountedClassStat(id: string, value: unknown): boolean {
	return isClassStatKey(id) && safeCount(value) === 0;
}
