import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { DEFAULT_SEASON, SEASON_MAP_LINEUPS } from "@renown/game-data";

import { communityMapsOfSeason } from "./season-community";

// R-08: the update page lists the community maps that are in the pool this
// season, read from the season lineups, not a hand-made list.

const PUBLIC = join(import.meta.dir, "..", "..", "..", "public");

describe("community maps of the season", () => {
	test("the lineups up to the season in force, each with its picture", () => {
		const maps = communityMapsOfSeason(DEFAULT_SEASON);
		const lineup = SEASON_MAP_LINEUPS.filter(
			(entry) => entry.season <= DEFAULT_SEASON.number
		).flatMap((entry) => entry.mapIds);
		expect(maps.map((map) => map.id)).toEqual(lineup);
		for (const map of maps) {
			expect(existsSync(join(PUBLIC, map.image))).toBe(true);
		}
	});

	test("a season before any lineup lists none", () => {
		expect(communityMapsOfSeason({ number: 0 })).toEqual([]);
	});
});
