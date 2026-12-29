import { describe, expect, test } from "bun:test";

import {
	CLASS_STAT_KEYS,
	CLASS_STATS,
	type ClassStatTotals,
	classStatCards,
	classStatStandings,
	isCatalogStatKey,
	isUncountedClassStat,
	MVM_STAT_KEYS,
	parseClassStatSheet,
	RANKED_CLASS_STATS,
	RUN_STAT_KEYS,
	rankStatBoard,
	TF_CLASS_IDS,
	TOP_PERCENT_FROM,
	topPercent,
} from "../src/index";
import { defined, pluginSource, texts } from "./plugin-source";

const ME = "76561198000000005";
const sheet = {
	career: { headshots: 7, robotsMilked: 40 },
	displayName: "Merc Five",
	season: { robotsMilked: 4 },
	seasonNumber: 3,
	steamId: ME,
	updatedAt: null,
};

describe("the class stats table", () => {
	test("every class has two stats of its own, each in the catalog", () => {
		for (const classId of TF_CLASS_IDS) {
			expect(CLASS_STATS[classId].length).toBe(2);
		}
		expect(new Set(RANKED_CLASS_STATS).size).toBe(TF_CLASS_IDS.length * 2);
		expect(RANKED_CLASS_STATS.every(isCatalogStatKey)).toBe(true);
	});

	test("every new stat is synced, in the run report and shown by a class", () => {
		for (const key of CLASS_STAT_KEYS) {
			expect(MVM_STAT_KEYS).toContain(key);
			expect(RUN_STAT_KEYS).toContain(key);
			expect(RANKED_CLASS_STATS).toContain(key);
		}
	});
});

describe("a merc's place in a class stat", () => {
	const field: ClassStatTotals[] = [
		{ counts: { robotsMilked: 90 }, steamId: "76561198000000001" },
		{ counts: { robotsMilked: 40 }, steamId: "76561198000000002" },
		{ counts: { robotsMilked: 40 }, steamId: "76561198000000009" },
		{ counts: { headshots: 3 }, steamId: "76561198000000003" },
		// The merc's own older row: their newer count is used instead.
		{ counts: { robotsMilked: 12 }, steamId: ME },
	];
	const mine: ClassStatTotals = { counts: { robotsMilked: 40 }, steamId: ME };

	test("counts the mercs with the stat, ties by Steam ID as on the board", () => {
		expect(classStatStandings(field, mine)).toEqual({
			robotsMilked: { of: 4, rank: 3 },
		});
		const board = rankStatBoard(
			[...field.slice(0, 4), mine].map(({ counts, steamId }) => ({
				displayName: steamId,
				steamId,
				value: counts.robotsMilked ?? 0,
			}))
		);
		expect(board.find((row) => row.steamId === ME)?.rank).toBe(3);
		expect(board.length).toBe(4);
	});

	test("no stat, no place; alone, the first of one", () => {
		expect(classStatStandings(field, { counts: {}, steamId: ME })).toEqual({});
		expect(classStatStandings([], mine)).toEqual({
			robotsMilked: { of: 1, rank: 1 },
		});
	});

	test("the top percent is rounded up, and left out where it says little", () => {
		expect(topPercent({ of: 1000, rank: 1 })).toBe(1);
		expect(topPercent({ of: 100, rank: 7 })).toBe(7);
		expect(topPercent({ of: 120, rank: 3 })).toBe(3);
		expect(topPercent({ of: 120, rank: 4 })).toBe(4);
		expect(topPercent({ of: 100, rank: 50 })).toBe(50);
		expect(topPercent({ of: 100, rank: 51 })).toBeNull();
		expect(topPercent({ of: TOP_PERCENT_FROM - 1, rank: 1 })).toBeNull();
		expect(topPercent({ of: 100, rank: 0 })).toBeNull();
	});
});

describe("the sheet with places", () => {
	test("an older API's sheet has none and still reads", () => {
		const parsed = parseClassStatSheet(sheet);
		expect(parsed?.classRanks).toBeUndefined();
		expect(parsed && classStatCards(parsed, "season")).toEqual([
			{
				classId: "scout",
				stats: [{ id: "robotsMilked", standing: null, value: 4 }],
			},
		]);
		expect(parseClassStatSheet(null)).toBeNull();
	});

	test("places are read per scope, and a broken one is left out", () => {
		const parsed = parseClassStatSheet({
			...sheet,
			classRanks: {
				career: {
					damage: { of: 9, rank: 1 },
					headshots: { of: 2, rank: 5 },
					robotsMilked: { of: 12, rank: 3 },
				},
				season: null,
			},
		});
		expect(parsed?.classRanks).toEqual({
			career: { robotsMilked: { of: 12, rank: 3 } },
			season: {},
		});
		expect(parsed && classStatCards(parsed, "career")).toEqual([
			{
				classId: "scout",
				stats: [
					{ id: "robotsMilked", standing: { of: 12, rank: 3 }, value: 40 },
				],
			},
			{
				classId: "sniper",
				stats: [{ id: "headshots", standing: null, value: 7 }],
			},
		]);
	});

	test("only a class's own new stat is hidden at 0", () => {
		expect(isUncountedClassStat("robotsMilked", 0)).toBe(true);
		expect(isUncountedClassStat("robotsMilked", undefined)).toBe(true);
		expect(isUncountedClassStat("robotsMilked", 1)).toBe(false);
		expect(isUncountedClassStat("damage", 0)).toBe(false);
	});
});

describe("the plugin's class stats match", () => {
	test("the same keys, last and in the same order", () => {
		expect(texts(pluginSource("mvm_stats.inc"), "g_MvmStatJsonNames")).toEqual([
			...MVM_STAT_KEYS,
		]);
		// The first class stat: from here on the plugin waits for an API that
		// takes them.
		expect(
			defined(pluginSource("class_stats.inc"), "RENOWN_FIRST_CLASS_STAT")
		).toBe("MvmStat_RobotsMilked");
		expect(MVM_STAT_KEYS.indexOf("robotsMilked")).toBe(
			MVM_STAT_KEYS.length - CLASS_STAT_KEYS.length
		);
	});
});
