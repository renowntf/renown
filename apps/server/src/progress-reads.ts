import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	type PublicRunSession,
	publicRunSession,
	type StoredServerProgress,
} from "./domain";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";
import { withSteamNames } from "./steam-names";

// What game servers reported: a player's progress snapshots and the matches.

/** How many of a merc's per-server rows one read looks at. */
const SERVER_ROWS_MAX = 64;

/** A row's season number; a missing or odd one means Season 0. */
function rowSeason(row: StoredServerProgress): number {
	const n = row.seasonNumber;
	return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0;
}

/** A whole, non-negative XP figure from a row, else 0. */
function rowXp(row: StoredServerProgress, key: string): number {
	const value = row.xp?.[key];
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

/**
 * One progress snapshot from all of a merc's per-server rows, newest first.
 * Each game server keeps its own row, so the newest row alone could be a
 * server the merc barely played on, and the header, service record and pass
 * would each show a different level (#58). So, like the pass
 * (season-pass-store.ts readSeasonXp):
 *
 * - career XP is the highest any server reports;
 * - season XP and pass level are the highest among rows of the newest season
 *   any server reports, and that season is the snapshot's season;
 * - everything else (stats, inventory, contracts, map) is the newest row's.
 */
export function mergeServerProgress(
	rows: readonly StoredServerProgress[]
): StoredServerProgress | undefined {
	const latest = rows[0];
	if (!latest) {
		return;
	}
	const season = Math.max(...rows.map(rowSeason));
	let career = 0;
	let seasonXp = 0;
	let passLevel = 0;
	for (const row of rows) {
		career = Math.max(career, rowXp(row, "career"));
		if (rowSeason(row) === season) {
			seasonXp = Math.max(seasonXp, rowXp(row, "season"));
			passLevel = Math.max(passLevel, rowXp(row, "seasonPassLevel"));
		}
	}
	return {
		...latest,
		seasonNumber: season,
		xp: {
			...latest.xp,
			career,
			season: seasonXp,
			seasonPassLevel: passLevel,
		},
	};
}

/**
 * A player's progress across every game server they synced from: the newest
 * row, with the levels and XP merged (mergeServerProgress).
 */
export async function latestServerProgress(
	db: Db,
	steamId: string
): Promise<StoredServerProgress | undefined> {
	const rows = await db
		.collection<StoredServerProgress>("renown_server_progress")
		.find({ steamId })
		.sort({ syncedAt: -1 })
		.limit(SERVER_ROWS_MAX)
		.toArray();
	return mergeServerProgress(rows);
}

/** `latestServerProgress` as an Effect for handlers. */
export const findLatestServerProgress = Effect.fn("findLatestServerProgress")(
	function* (steamId: string) {
		const database = yield* Database;
		return yield* database.run((db) => latestServerProgress(db, steamId));
	}
);

/** The latest matches. Empty until a server reports a real one. */
export const readRecentRuns = Effect.fn("readRecentRuns")(
	function* (limit: number) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection("renown_run_sessions")
				.find({})
				.sort({ syncedAt: -1 })
				.limit(limit)
				.toArray()
		);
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
