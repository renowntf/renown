import { describe, expect, test } from "bun:test";

import {
	COUNTRY_CODES,
	COUNTRY_HIDDEN,
	type NationCandidate,
	onlyRegion,
	PLAYER_REGION_IDS,
	PLAYER_REGIONS,
	parseRegions,
	playerRegionCountries,
	playerRegionOf,
	rankRegions,
	regionMapProblems,
	SERVER_REGIONS,
	withPlayerRegions,
} from "../src/index";

function merc(
	steamId: string,
	country: string | null,
	score: number
): NationCandidate {
	return {
		country,
		displayName: `Merc ${steamId}`,
		score,
		steamId,
		unit: "level",
		value: score,
	};
}

describe("player regions", () => {
	test("every country code sits in exactly one region", () => {
		expect(regionMapProblems()).toEqual([]);
		const counted = PLAYER_REGIONS.reduce(
			(sum, region) => sum + region.countries.length,
			0
		);
		expect(counted).toBe(COUNTRY_CODES.length);
		for (const code of COUNTRY_CODES) {
			const holders = PLAYER_REGIONS.filter((region) =>
				region.countries.includes(code)
			);
			expect(holders.length).toBe(1);
		}
	});

	test("the nine regions of the brief", () => {
		expect([...PLAYER_REGION_IDS]).toEqual([
			"sea",
			"east-asia",
			"south-asia",
			"oceania",
			"europe",
			"north-america",
			"south-america",
			"mena",
			"africa",
		]);
		for (const region of PLAYER_REGIONS) {
			expect(region.name.length).toBeGreaterThan(0);
			expect(region.short.length).toBeGreaterThan(0);
		}
	});

	test("known countries land where the brief says", () => {
		expect(playerRegionOf("SG")).toBe("sea");
		expect(playerRegionOf("ph")).toBe("sea");
		expect(playerRegionOf("JP")).toBe("east-asia");
		expect(playerRegionOf("IN")).toBe("south-asia");
		expect(playerRegionOf("AU")).toBe("oceania");
		expect(playerRegionOf("GB")).toBe("europe");
		expect(playerRegionOf("RU")).toBe("europe");
		expect(playerRegionOf("TR")).toBe("europe");
		expect(playerRegionOf("US")).toBe("north-america");
		expect(playerRegionOf("MX")).toBe("north-america");
		expect(playerRegionOf("PA")).toBe("north-america");
		expect(playerRegionOf("JM")).toBe("north-america");
		expect(playerRegionOf("BR")).toBe("south-america");
		expect(playerRegionOf("EG")).toBe("mena");
		expect(playerRegionOf("SA")).toBe("mena");
		expect(playerRegionOf("ZA")).toBe("africa");
	});

	test("hidden, unknown and bad codes have no region", () => {
		expect(playerRegionOf(COUNTRY_HIDDEN)).toBeNull();
		expect(playerRegionOf(null)).toBeNull();
		expect(playerRegionOf("ZZ")).toBeNull();
		expect(playerRegionOf(42)).toBeNull();
		expect(playerRegionCountries("atlantis")).toEqual([]);
	});

	test("player regions are not the matchmaking server regions", () => {
		const serverIds = SERVER_REGIONS.map((region) => region.id as string);
		expect(
			serverIds.every(
				(id) => !(PLAYER_REGION_IDS as readonly string[]).includes(id)
			)
		).toBe(true);
	});
});

describe("region filter", () => {
	const board = [
		{ country: "SG", rank: 1 },
		{ country: "US", rank: 2 },
		{ country: null, rank: 3 },
		{ country: "MY", rank: 4 },
	];

	test("keeps one region, ranked again from 1", () => {
		expect(onlyRegion(board, "sea")).toEqual([
			{ country: "SG", rank: 1 },
			{ country: "MY", rank: 2 },
		]);
		expect(onlyRegion(board, "europe")).toEqual([]);
	});

	test("every entry gets its region, null without a country", () => {
		expect(withPlayerRegions(board).map((entry) => entry.region)).toEqual([
			"sea",
			"north-america",
			null,
			"sea",
		]);
	});
});

describe("Regions ranking", () => {
	test("sums the top 10 mercs and needs 3", () => {
		const candidates = [
			// Southeast Asia: 12 mercs from two countries, only the best 10 count.
			...Array.from({ length: 12 }, (_, i) =>
				merc(`sea${i}`, i % 2 ? "SG" : "MY", 100 - i)
			),
			// Europe: 3 strong mercs.
			merc("eu1", "DE", 900),
			merc("eu2", "GB", 50),
			merc("eu3", "FR", 50),
			// Oceania: only 2 mercs, not ranked.
			merc("oc1", "AU", 5000),
			merc("oc2", "NZ", 5000),
		];
		const rows = rankRegions(candidates);
		expect(rows.map((row) => row.region)).toEqual(["europe", "sea"]);
		const sea = rows.find((row) => row.region === "sea");
		expect(sea?.score).toBe(
			[100, 99, 98, 97, 96, 95, 94, 93, 92, 91].reduce((a, b) => a + b, 0)
		);
		expect(sea?.mercs).toBe(12);
		expect(sea?.countries).toBe(2);
		expect(sea?.top.steamId).toBe("sea0");
		expect(rows[0]?.rank).toBe(1);
		expect(rows[0]?.score).toBe(1000);
		expect(rows[0]?.short).toBe("EU");
	});

	test("hidden or unknown countries and zero scores are left out; a merc counts once", () => {
		const rows = rankRegions([
			merc("a", "SG", 10),
			merc("a", "SG", 30),
			merc("b", "TH", 10),
			merc("c", null, 999),
			merc("d", COUNTRY_HIDDEN, 999),
			merc("e", "VN", 0),
		]);
		expect(rows).toEqual([]);
		const counted = rankRegions([
			merc("a", "SG", 10),
			merc("a", "SG", 30),
			merc("b", "TH", 10),
			merc("f", "VN", 5),
		]);
		expect(counted[0]?.score).toBe(45);
		expect(counted[0]?.mercs).toBe(3);
	});

	test("ties go to more mercs, then region order", () => {
		const rows = rankRegions(
			[
				merc("a", "US", 10),
				merc("b", "CA", 10),
				merc("c", "DE", 10),
				merc("d", "FR", 10),
			],
			{ minMercs: 1 }
		);
		expect(rows.map((row) => row.region)).toEqual(["europe", "north-america"]);
	});

	test("the site reads the answer back and drops bad rows", () => {
		const answer = parseRegions({
			minMercs: 3,
			regions: [
				{
					countries: 2,
					mercs: 4,
					rank: 1,
					region: "sea",
					score: 120,
					top: { displayName: "Ace", steamId: "1", unit: "level", value: 60 },
				},
				{ region: "atlantis", top: { displayName: "x", steamId: "2" } },
			],
			scope: "career",
			scoreRule: "value",
			topMercs: 10,
		});
		expect(answer?.regions).toHaveLength(1);
		expect(answer?.regions[0]?.name).toBe("Southeast Asia");
		expect(answer?.regions[0]?.short).toBe("SEA");
		expect(parseRegions({})).toBeNull();
	});
});
