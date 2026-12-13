import { Clock, Effect } from "effect";

import { readSummaries } from "./steam-friends";

// A game server's sync carries no player name, so what it writes to a board
// or a run reads "Steam 123456". The public reads swap that for the merc's
// Steam name, as the MvM stat boards already do.

/**
 * The rows with each merc's Steam name in place of the stand-in. A row
 * without a Steam ID, a Steam failure or a missing Steam key keeps the name
 * it has.
 */
export function withSteamNames<
	T extends { displayName: string; steamId?: string | null },
>(rows: readonly T[]): Effect.Effect<T[]> {
	return Effect.gen(function* () {
		const steamIds = [
			...new Set(rows.flatMap((row) => (row.steamId ? [row.steamId] : []))),
		];
		if (steamIds.length === 0) {
			return [...rows];
		}
		const now = yield* Clock.currentTimeMillis;
		const names = yield* Effect.promise(() =>
			readSummaries(steamIds, now).catch(
				() => new Map<string, { displayName: string }>()
			)
		);
		return rows.map((row) => {
			const name = row.steamId
				? names.get(row.steamId)?.displayName
				: undefined;
			return name ? { ...row, displayName: name } : row;
		});
	});
}
