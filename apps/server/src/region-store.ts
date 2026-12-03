import {
	onlyRegion,
	playerRegionCountries,
	playerRegionOf,
	resolveCountry,
	withPlayerRegions,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import {
	COUNTRY_MERCS_LIMIT,
	PLAYER_COUNTRIES,
	type StoredPlayerCountry,
} from "./country-store";
import { orUnavailable } from "./http";
import { Database } from "./services/database";

// The region filter on every board (rules in game-data region-boards.ts).
// A region is a group of countries, so it reads the same country documents
// (country-store.ts) and keeps the same privacy rule: a merc who hid their
// country, or has none, is in no region.

const UNAVAILABLE = "Region boards are not available right now";

/** The Steam ids of every merc whose shown country is in the region. */
export async function mercsOfRegion(db: Db, region: string): Promise<string[]> {
	const codes = playerRegionCountries(region);
	if (codes.length === 0) {
		return [];
	}
	const rows = await db
		.collection<StoredPlayerCountry>(PLAYER_COUNTRIES)
		.find(
			{ country: { $in: [...codes] } },
			{ projection: { _id: 1, site: 1, steam: 1 } }
		)
		.limit(COUNTRY_MERCS_LIMIT)
		.toArray();
	// The stored `country` is a copy; the rules decide.
	return rows
		.filter((row) => playerRegionOf(resolveCountry(row)) === region)
		.map((row) => row._id);
}

/** The Steam ids of one region's mercs, or undefined without a filter. */
export const regionMercs = Effect.fn("regionMercs")(function* (
	region: string | undefined
) {
	if (!region) {
		return undefined;
	}
	const database = yield* Database;
	return yield* database
		.run((db) => mercsOfRegion(db, region))
		.pipe(orUnavailable(UNAVAILABLE));
});

/**
 * Every entry (already carrying its country) with its region; with a region
 * filter, only that region's entries, ranked again from 1.
 */
export function regionView<T extends { country?: string | null; rank: number }>(
	entries: readonly T[],
	region: string | undefined
) {
	const placed = withPlayerRegions(entries);
	return region ? onlyRegion(placed, region) : placed;
}
