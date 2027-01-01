import {
	casualXpRequiredForLevel,
	DEFAULT_PROGRESSION,
	getCasualProgression,
	MAX_PASS_LEVELS,
	safeCount,
	STAT_CATALOG,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	type PublicRunSession,
	publicRunSession,
	type StoredServerProgress,
} from "./domain";
import { orDefault } from "./lib/or-default";
import { withoutRenamed } from "./renamed-servers";
import { privateServers } from "./server-access-store";
import { Database } from "./services/database";
import { readSiteTokens } from "./site-tokens";
import { readSiteXp } from "./site-xp";
import { withSteamNames } from "./steam-names";

// What game servers reported: a player's progress snapshots and the matches.

/** How many of a merc's per-server rows one read looks at. */
const SERVER_ROWS_MAX = 64;

/** Season XP stops at level 100; more of it is overtime (levels-store.ts). */
const SEASON_XP_MAX = casualXpRequiredForLevel(MAX_PASS_LEVELS);

/** A row's season number; a missing or odd one means Season 0. */
function rowSeason(row: StoredServerProgress): number {
	const n = row.seasonNumber;
	return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0;
}

/** When the API took a row; a row from before that, the server's clock. */
function rowTime(row: StoredServerProgress): number {
	const at = row.receivedAt ?? row.syncedAt;
	return at instanceof Date ? at.getTime() : 0;
}

/** The row the API took last; of rows taken at once, the first. */
function newestRow(
	rows: readonly StoredServerProgress[]
): StoredServerProgress | undefined {
	let newest: StoredServerProgress | undefined;
	for (const row of rows) {
		if (!newest || rowTime(row) > rowTime(newest)) {
			newest = row;
		}
	}
	return newest;
}

/** Adds an inventory's whole, positive counts into `into`. */
export function addCounts(into: Record<string, number>, counts: unknown): void {
	if (typeof counts !== "object" || counts === null) {
		return;
	}
	for (const [key, count] of Object.entries(counts)) {
		const value =
			typeof count === "number" && Number.isFinite(count) && count > 0
				? Math.trunc(count)
				: 0;
		if (value > 0) {
			into[key] = (into[key] ?? 0) + value;
		}
	}
}

/** All the tokens an inventory holds, whole and positive, else 0. */
export function tokenTotal(inventory: unknown): number {
	const counts: Record<string, number> = {};
	if (typeof inventory === "object" && inventory !== null) {
		addCounts(counts, (inventory as { tokens?: unknown }).tokens);
	}
	return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

/**
 * What a merc holds across all their game servers (#273). Each server keeps
 * its own tokens and spell tokens, so the merc holds every server's, added
 * up, with the tokens from the site that no server has yet (site-tokens.ts);
 * the spell equipped is the one the newest report names.
 */
function mergeInventory(
	rows: readonly StoredServerProgress[],
	newest: StoredServerProgress | undefined,
	siteTokens: Readonly<Record<string, number>> | undefined
): StoredServerProgress["inventory"] | undefined {
	const tokens: Record<string, number> = {};
	const spellTokens: Record<string, number> = {};
	addCounts(tokens, siteTokens);
	let reported = siteTokens !== undefined;
	for (const row of rows) {
		if (row.inventory) {
			reported = true;
			addCounts(tokens, row.inventory.tokens);
			addCounts(spellTokens, row.inventory.spellTokens);
		}
	}
	if (!reported) {
		return;
	}
	const equipped =
		newest?.inventory?.equippedSpell ??
		rows.find((row) => row.inventory?.equippedSpell)?.inventory?.equippedSpell;
	return {
		...(equipped === undefined ? {} : { equippedSpell: equipped }),
		spellTokens,
		tokens,
	};
}

/**
 * A merc's stats over all their game servers. Each server counts only what the
 * merc did there, so counters add up; of a best (best wave, best haul) the
 * highest counts. A stat no server has is left out, and so is the whole answer
 * when no row holds stats.
 */
function mergeStats(
	rows: readonly StoredServerProgress[]
): Record<string, number> | undefined {
	const reported = rows.flatMap((row) => (row.stats ? [row.stats] : []));
	if (reported.length === 0) {
		return;
	}
	const merged: Record<string, number> = {};
	for (const { id, kind } of STAT_CATALOG) {
		let value = 0;
		for (const stats of reported) {
			const count = safeCount(stats[id]);
			value = kind === "best" ? Math.max(value, count) : value + count;
		}
		if (value > 0) {
			merged[id] = safeCount(value);
		}
	}
	return merged;
}

/** A whole, non-negative XP figure from a row, else 0. */
function rowXp(row: StoredServerProgress, key: string): number {
	const value = row.xp?.[key];
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

/** How a merc's rows are added up. */
export interface XpCount {
	/**
	 * The season in force, or null when seasons keep their XP (Admin's
	 * seasons.resetXp off) and every row's season XP counts. Left out, the
	 * newest season a server reports counts, without the site's XP in it.
	 */
	seasonNumber?: number | null;
	/**
	 * What of `siteXp` is dated in the season that counts (#136); all of it
	 * when left out.
	 */
	siteSeasonXp?: number;
	/** Tokens from the site that no server's report holds yet. */
	siteTokens?: Readonly<Record<string, number>>;
	/** XP from the site that no server's report holds yet (site-xp.ts). */
	siteXp?: number;
}

/**
 * One progress snapshot from all of a merc's per-server rows, newest first,
 * with one level from all their XP (#133). Every game server keeps its own
 * count of what the merc earned there, so:
 *
 * - career XP is the sum of every server's, plus the site's;
 * - season XP is the same sum over the rows of the season that counts, plus
 *   the site's earned in it, up to level 100, and the pass level comes from
 *   it;
 * - the inventory is every server's tokens added up (#273), plus the site's;
 * - the stats are every server's added up, and the highest of each best;
 * - everything else (contracts, map) is the newest row's: the one the API took
 *   last, not the one whose server clock reads latest.
 *
 * A renamed server's old row does not count once it has a new one
 * (renamed-servers.ts).
 *
 * A merc with XP or tokens from the site only gets a snapshot with just those:
 * no server, map or sync time.
 */
export function mergeServerProgress(
	held: readonly StoredServerProgress[],
	{ seasonNumber, siteSeasonXp, siteTokens, siteXp = 0 }: XpCount = {},
	steamId = held[0]?.steamId ?? ""
): StoredServerProgress | undefined {
	const rows = withoutRenamed(held, (row) => row.serverId);
	const latest = newestRow(rows);
	if (!latest && siteXp <= 0 && !siteTokens) {
		return;
	}
	const siteSeason = siteXp > 0 ? (seasonNumber ?? 0) : 0;
	const season = Math.max(siteSeason, ...rows.map(rowSeason));
	let career = siteXp;
	let seasonXp = seasonNumber === undefined ? 0 : (siteSeasonXp ?? siteXp);
	// A server counts as overtime only what is past level 100 on itself
	// (levels-store.ts), so what the sum has over it is counted here (#1154).
	let reported = seasonXp;
	for (const row of rows) {
		career += rowXp(row, "career");
		if (seasonNumber === null || rowSeason(row) === season) {
			const xp = rowXp(row, "season");
			seasonXp += xp;
			reported += Math.min(xp, SEASON_XP_MAX);
		}
	}
	seasonXp = Math.min(seasonXp, SEASON_XP_MAX);
	const seasonOverXp = Math.max(0, reported - SEASON_XP_MAX);
	const inventory = mergeInventory(rows, latest, siteTokens);
	const stats = mergeStats(rows);
	return {
		...(latest ?? { steamId }),
		...(inventory ? { inventory } : {}),
		...(stats ? { stats } : {}),
		seasonNumber: season,
		...(seasonOverXp > 0 ? { seasonOverXp } : {}),
		xp: {
			...(latest?.xp ?? {
				weeklyBoostBank: DEFAULT_PROGRESSION.weeklyBoostXpBank,
			}),
			career,
			season: seasonXp,
			seasonPassLevel: getCasualProgression(seasonXp).level,
		},
	};
}

/**
 * The season XP past level 100 that only a merc's servers and the site
 * together have, in this season. It counts toward stars, next to the overtime
 * each server reports.
 */
export function seasonOverXpOf(
	progress: StoredServerProgress | undefined,
	seasonNumber: number
): number {
	return progress?.seasonNumber === seasonNumber
		? (progress.seasonOverXp ?? 0)
		: 0;
}

/** What of a row a merc's XP needs: not its stats, contracts or inventory. */
export const XP_FIELDS = {
	receivedAt: 1,
	seasonNumber: 1,
	serverId: 1,
	steamId: 1,
	syncedAt: 1,
	xp: 1,
} as const;

/**
 * `latestServerProgress` of many mercs at once, by Steam ID. A caller that
 * shows levels only reads `XP_FIELDS`, not the mercs' whole rows.
 */
export async function latestProgressOf(
	db: Db,
	steamIds: readonly string[],
	seasonNumber?: number | null,
	fields?: typeof XP_FIELDS
): Promise<Map<string, StoredServerProgress>> {
	const merged = new Map<string, StoredServerProgress>();
	if (steamIds.length === 0) {
		return merged;
	}
	const rows = await db
		.collection<StoredServerProgress>("renown_server_progress")
		.find(
			{ steamId: { $in: [...steamIds] } },
			fields ? { projection: fields } : {}
		)
		.sort({ syncedAt: -1 })
		.limit(SERVER_ROWS_MAX * steamIds.length)
		.toArray();
	const [siteXp, siteTokens] = await Promise.all([
		readSiteXp(db, steamIds, rows, seasonNumber),
		// XP_FIELDS has no inventory to add them to.
		fields ? null : readSiteTokens(db, steamIds),
	]);
	for (const steamId of steamIds) {
		const site = siteXp.get(steamId);
		const progress = mergeServerProgress(
			rows.filter((row) => row.steamId === steamId),
			{
				seasonNumber,
				siteSeasonXp: site?.season,
				siteTokens: siteTokens?.get(steamId),
				siteXp: site?.career,
			},
			steamId
		);
		if (progress) {
			merged.set(steamId, progress);
		}
	}
	return merged;
}

/**
 * A merc's progress across every game server they synced from and the site:
 * the newest row, with the XP, stats and tokens added up (mergeServerProgress).
 * A caller that needs the XP only reads `XP_FIELDS`.
 */
export async function latestServerProgress(
	db: Db,
	steamId: string,
	seasonNumber?: number | null,
	fields?: typeof XP_FIELDS
): Promise<StoredServerProgress | undefined> {
	const found = await latestProgressOf(db, [steamId], seasonNumber, fields);
	return found.get(steamId);
}

/** `latestServerProgress` as an Effect for handlers. */
export const findLatestServerProgress = Effect.fn("findLatestServerProgress")(
	function* (
		steamId: string,
		seasonNumber?: number | null,
		fields?: typeof XP_FIELDS
	) {
		const database = yield* Database;
		return yield* database.run((db) =>
			latestServerProgress(db, steamId, seasonNumber, fields)
		);
	}
);

/**
 * The latest matches. Empty until a server reports a real one. A match on a
 * private server is not listed.
 */
export const readRecentRuns = Effect.fn("readRecentRuns")(
	function* (limit: number) {
		const database = yield* Database;
		const rows = yield* database.run(async (db) => {
			const hidden = await privateServers(db);
			return await db
				.collection("renown_run_sessions")
				.find({ private: { $ne: true }, serverId: { $nin: [...hidden] } })
				.sort({ syncedAt: -1 })
				.limit(limit)
				.toArray();
		});
		// The run carries the merc's Steam name, not the sync's "Steam 123456".
		const named = yield* withSteamNames(
			rows.map((row) => publicRunSessionNamed(row))
		);
		return named.map(({ steamId: _steamId, ...run }): PublicRunSession => run);
	},
	orDefault((): readonly PublicRunSession[] => [])
);

/** A run as the portal shows it, still holding the merc's Steam ID. */
function publicRunSessionNamed(
	row: Record<string, unknown>
): PublicRunSession & { steamId?: string } {
	return {
		...publicRunSession(row),
		...(typeof row.steamId === "string" ? { steamId: row.steamId } : {}),
	};
}
