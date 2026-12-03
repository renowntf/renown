import { Effect } from "effect";

import { withCountries } from "./country-store";
import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

// Small helpers for reading a leaderboard (store.ts readLeaderboardEntries):
// the map board, the country filter, and every entry's country.

/** How many places a leaderboard answers. */
export const LEADERBOARD_SIZE = 50;
/** Most stored rows a map board or a Nations ranking reads. */
export const BOARD_SCAN_LIMIT = 20_000;

export interface LeaderboardReadOptions {
	/** More places than a board shows, for the Nations ranking. */
	limit?: number;
	/** Only these mercs (a country filter). */
	only?: readonly string[];
}

/** The Mongo filter that keeps a board to some mercs, or none. */
export function onlyFilter(options: LeaderboardReadOptions) {
	return options.only ? { steamId: { $in: [...options.only] } } : {};
}

/**
 * Each merc once, at their first row. The rows come best first, so a map
 * board keeps every merc's fastest clear of any mission on the map.
 */
export function firstPerMerc<T extends { steamId?: unknown }>(
	rows: readonly T[]
): T[] {
	const seen = new Set<string>();
	return rows.filter((row) => {
		if (typeof row.steamId !== "string") {
			return true;
		}
		if (seen.has(row.steamId)) {
			return false;
		}
		seen.add(row.steamId);
		return true;
	});
}

/**
 * Gives every entry its merc's country, null when hidden or unknown. A
 * failed read leaves every flag off, never the board.
 */
export function entriesWithCountries<T extends { steamId?: string | null }>(
	entries: readonly T[]
) {
	const none = (): (T & { country: string | null })[] =>
		entries.map((entry) => ({ ...entry, country: null }));
	return Effect.gen(function* () {
		const database = yield* Database;
		return yield* database
			.run((db) => withCountries(db, entries))
			.pipe(orDefault(none));
	});
}
