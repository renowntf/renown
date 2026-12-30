import {
	onlyRegion,
	playerRegionCountries,
	playerRegionOf,
	resolveCountry,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { countryMercs, countryView } from "./country-boards-store";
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

/** What a board may be narrowed to: a country, a region, or both. */
export interface BoardFilter {
	country?: string | undefined;
	region?: string | undefined;
}

/**
 * The Steam ids a filtered board ranks, or undefined without a filter. The
 * board keeps only them BEFORE it cuts to its top 50. A country and a region
 * together keep the mercs who are in both.
 */
export const boardMercs = Effect.fn("boardMercs")(function* (
	filter: BoardFilter
) {
	const [inCountry, inRegion] = yield* Effect.all(
		[countryMercs(filter.country), regionMercs(filter.region)],
		{ concurrency: "unbounded" }
	);
	if (!(inCountry && inRegion)) {
		return inCountry ?? inRegion;
	}
	const kept = new Set(inRegion);
	return inCountry.filter((steamId) => kept.has(steamId));
});

/** Every entry with its country; with a filter, only the mercs it names,
 *  ranked again from 1. */
export function boardView<
	T extends { country?: string | null; rank: number; steamId?: string | null },
>(entries: readonly T[], filter: BoardFilter) {
	return Effect.gen(function* () {
		const shown = yield* countryView(entries, filter.country);
		return filter.region ? onlyRegion(shown, filter.region) : shown;
	});
}
