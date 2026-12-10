import { describe, expect, test } from "bun:test";

import {
	addStatTotals,
	COMMUNITY_STAT_KEYS,
	DEFAULT_STATS,
	formatStatFull,
	formatStatShort,
	MVM_STAT_KEYS,
	parseCommunityStats,
	parseRunScoreboard,
	parseStatBoard,
	rankStatBoard,
	RUN_STAT_KEYS,
	STAT_CATALOG,
	STAT_DELTA_CAP,
	STAT_GROUPS,
	safeCount,
	statDeltas,
	statShownValue,
	statsOfGroup,
} from "../src/index";

describe("stat catalog", () => {
	test("lists every older stat and every new one once", () => {
		const ids = STAT_CATALOG.map((entry) => entry.id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const key of Object.keys(DEFAULT_STATS)) {
			expect(ids).toContain(key as never);
		}
		for (const key of MVM_STAT_KEYS) {
			expect(ids).toContain(key);
		}
		expect(ids.length).toBe(
			Object.keys(DEFAULT_STATS).length + MVM_STAT_KEYS.length
		);
	});

	test("every group has stats, and every stat a label and unit", () => {
		for (const group of STAT_GROUPS) {
			expect(statsOfGroup(group.id).length).toBeGreaterThan(0);
		}
		for (const entry of STAT_CATALOG) {
			expect(entry.label.length).toBeGreaterThan(0);
			expect(entry.unit.length).toBeGreaterThan(0);
			expect(`${entry.label} ${entry.source}`).not.toContain("—");
		}
	});

	test("the owner's example set is all there", () => {
		const ids = new Set(STAT_CATALOG.map((entry) => entry.id));
		for (const key of [
			"damage",
			"robotsKilled",
			"giantsKilled",
			"medicRobotsKilled",
			"bombCarriersKilled",
			"ammoFired",
			"healing",
			"creditsCollected",
			"tankDamage",
			"tanksDestroyed",
			"supportPoints",
			"deaths",
			"points",
			"topWaves",
			"canteensUsed",
			"timePlayedSeconds",
			"wavesCleared",
			"wavesLost",
			"flawlessVictories",
			"damageTaken",
		]) {
			expect(ids.has(key as never)).toBe(true);
		}
	});

	test("bests are not summed for the community, and runs have no flawless key", () => {
		expect(COMMUNITY_STAT_KEYS).not.toContain("bestWave");
		expect(COMMUNITY_STAT_KEYS).not.toContain("bestHaul");
		expect(RUN_STAT_KEYS).not.toContain("flawlessVictories" as never);
		expect(RUN_STAT_KEYS).toContain("tankDamage");
	});

	test("a run's scoreboard holds every TF2 MvM scoreboard column", () => {
		// Score, Damage, Tank, Healing, Support and Credits, as
		// tf_hud_mann_vs_machine_scoreboard.cpp lays them out.
		for (const key of [
			"points",
			"damage",
			"tankDamage",
			"healing",
			"supportPoints",
			"creditsCollected",
		] as const) {
			expect(RUN_STAT_KEYS).toContain(key);
		}
	});
});

describe("64-bit safe counts", () => {
	test("a total past 2^31 stays positive and exact", () => {
		let total: Record<string, number> = { ammoFired: 2_147_483_000 };
		for (let sync = 0; sync < 40; sync++) {
			total = addStatTotals(total, { ammoFired: 2_000_000_000 });
		}
		expect(total.ammoFired).toBe(82_147_483_000);
		expect(total.ammoFired).toBeGreaterThan(2 ** 31);
		// The community example that wrapped negative in a 32-bit total.
		expect(
			addStatTotals({ ammoFired: 84_812_139_528 }, { ammoFired: 1 }).ammoFired
		).toBe(84_812_139_529);
	});

	test("counts are never negative, never fractional and never past 2^53", () => {
		expect(safeCount(-5)).toBe(0);
		expect(safeCount(3.9)).toBe(3);
		expect(safeCount(Number.NaN)).toBe(0);
		expect(safeCount(10n ** 20n)).toBe(Number.MAX_SAFE_INTEGER);
		expect(safeCount({ toNumber: () => 5_000_000_000 })).toBe(5_000_000_000);
		expect(safeCount("12")).toBe(0);
	});

	test("deltas skip resets and stop at the cap", () => {
		expect(
			statDeltas({ kills: 10, deaths: 5 }, { kills: 12, deaths: 1 })
		).toEqual({ kills: 2 });
		expect(statDeltas(null, { ammoFired: 9_000_000_000 })).toEqual({
			ammoFired: STAT_DELTA_CAP,
		});
		expect(
			statDeltas({ ammoFired: 3_000_000_000 }, { ammoFired: 3_000_000_123 })
		).toEqual({ ammoFired: 123 });
	});
});

describe("readable numbers", () => {
	test("full and short forms", () => {
		expect(formatStatFull(140_278_020_214)).toBe("140,278,020,214");
		expect(formatStatShort(140_278_020_214)).toBe("140.3B");
		expect(formatStatShort(999_960)).toBe("1M");
		expect(formatStatShort(140_340_000_000)).toBe("140.3B");
		expect(formatStatShort(2_500_000)).toBe("2.5M");
		expect(formatStatShort(9_999)).toBe("9,999");
		expect(formatStatShort(12_440)).toBe("12.4K");
		expect(formatStatShort(-4)).toBe("0");
	});

	test("time is shown in hours", () => {
		expect(statShownValue("timePlayedSeconds", 9_000)).toBe(2.5);
		expect(statShownValue("kills", 9_000)).toBe(9_000);
	});
});

describe("boards and answers", () => {
	test("ranks highest first and drops zeros", () => {
		const rows = rankStatBoard([
			{ displayName: "B", steamId: "76561198000000002", value: 50 },
			{ displayName: "A", steamId: "76561198000000001", value: 50 },
			{ displayName: "C", steamId: "76561198000000003", value: 0 },
			{ displayName: "D", steamId: "76561198000000004", value: 3_000_000_000 },
		]);
		expect(rows.map((row) => [row.rank, row.displayName])).toEqual([
			[1, "D"],
			[2, "A"],
			[3, "B"],
		]);
		expect(rows[0]?.country).toBeNull();
	});

	test("parsers keep known keys only", () => {
		expect(parseStatBoard({ rows: [], stat: "nope" })).toBeNull();
		expect(
			parseStatBoard({
				rows: [{ displayName: "A", rank: 1, steamId: "1", value: 4 }],
				scope: "season",
				stat: "tankDamage",
			})?.rows[0]?.value
		).toBe(4);
		expect(
			parseCommunityStats({ career: { bogus: 1, kills: 7 }, mercs: 2 })?.career
		).toEqual({ kills: 7 });
		expect(
			parseRunScoreboard({ flawlessVictories: 1, tankDamage: 900 })
		).toEqual({ tankDamage: 900 });
		expect(parseRunScoreboard(null)).toBeUndefined();
	});
});
