import { describe, expect, test } from "bun:test";
import {
	COMPETITIVE_LINE_LIMIT,
	MAP_TOTALS_LIMIT,
	winRatio,
} from "@renown/game-data";

import {
	competitiveLine,
	competitiveMatch,
	competitivePipeline,
	mapTotalsPipeline,
	RUN_ROW_LIMIT,
	shapeCompetitive,
	shapeMapTotalsBoard,
	shapeMapTotalsSheet,
	stillPlayed,
	TtlCache,
} from "./run-stats";

// Example data only: the maps, missions and mercs below are made up.

const NOW = new Date("2026-11-30T12:00:00.000Z");
const ADA = "76561198000000001";

type Stage = Record<string, unknown>;

function stage(pipeline: Stage[], name: string): Stage[] {
	return pipeline.filter((entry) => name in entry);
}

/** The body of one stage (its `$group`, `$facet` and so on); fails the test when the stage is missing. */
function body(entry: Stage | undefined, name: string): Stage {
	const value = entry?.[name];
	if (typeof value !== "object" || value === null) {
		throw new Error(`no ${name} stage`);
	}
	return value as Stage;
}

describe("win ratio", () => {
	test("is clears over attempts, to three places", () => {
		expect(winRatio(1, 3)).toBe(0.333);
		expect(winRatio(2, 3)).toBe(0.667);
		expect(winRatio(4, 4)).toBe(1);
	});

	test("is 0 with no attempts and never above 1", () => {
		expect(winRatio(0, 0)).toBe(0);
		expect(winRatio(5, 0)).toBe(0);
		expect(winRatio(9, 3)).toBe(1);
	});
});

describe("competitive match", () => {
	test("leaves Blitz, endless runs and runs with a cheat out of every scope", () => {
		for (const scope of ["map", "mission", "player"] as const) {
			expect(competitiveMatch(scope, null)).toEqual({
				invalid: { $ne: true },
				mode: { $ne: "expedition" },
				playlistId: { $nin: ["blitz", "gauntlet"] },
			});
		}
	});

	test("narrows to the merc, mission or map asked for", () => {
		expect(competitiveMatch("player", ADA)).toMatchObject({ steamId: ADA });
		expect(competitiveMatch("mission", "mvm_decoy_advanced-pop")).toMatchObject(
			{ missionId: "mvm_decoy_advanced-pop" }
		);
		expect(competitiveMatch("map", "mvm_decoy")).toMatchObject({
			map: "mvm_decoy",
		});
	});
});

describe("runs still played", () => {
	const startedAt = "2026-11-30T11:40:00.000Z";
	const running = [
		{ mode: "rift", runId: "mvm_decoy-1", serverId: "one", startedAt },
		{ mode: "expedition", runId: "ctf_2fort-1", serverId: "two", startedAt },
		{ mode: "rift", runId: null, serverId: "three", startedAt },
	];
	const playing = [
		{ completed: { $ne: true }, runId: "mvm_decoy-1", serverId: "one" },
		...["two", "three"].map((serverId) => ({
			completed: { $ne: true },
			serverId,
			syncedAt: { $gte: new Date(startedAt) },
		})),
	];

	test("an unfinished row of a running match is one, by its run or its time", () => {
		expect(stillPlayed(running)).toEqual(playing);
	});

	test("they stay out of every answer until they end", () => {
		const live = stillPlayed(running);
		for (const pipeline of [
			competitivePipeline("map", "mvm_decoy", live),
			mapTotalsPipeline("mvm_decoy", live),
			mapTotalsPipeline(null, live),
		]) {
			expect(body(pipeline[0], "$match").$nor).toEqual(playing);
		}
	});
});

describe("pipelines", () => {
	test("read newest rows first, capped, and fold mercs into runs", () => {
		const pipeline = competitivePipeline("map", "mvm_decoy");
		expect(pipeline[0]).toEqual({
			$match: {
				invalid: { $ne: true },
				map: "mvm_decoy",
				mode: { $ne: "expedition" },
				playlistId: { $nin: ["blitz", "gauntlet"] },
			},
		});
		expect(pipeline[1]).toEqual({ $sort: { syncedAt: -1 } });
		expect(pipeline[2]).toEqual({ $limit: RUN_ROW_LIMIT });
		const [group] = stage(pipeline, "$group");
		expect(body(group, "$group")._id).toEqual({
			// An Expedition merc's row names the squad's run (#1202).
			runId: { $ifNull: ["$squadRun.runId", "$runId"] },
			serverId: "$serverId",
		});
	});

	test("a run the squad cleared is a clear when every merc joined late", () => {
		const own = { $eq: ["$completed", true] };
		const squad = {
			$or: [
				own,
				{
					$and: [
						{ $eq: ["$squadCompleted", true] },
						{ $not: ["$objectiveWin"] },
					],
				},
			],
		};
		for (const [pipeline, row] of [
			[mapTotalsPipeline(null), squad],
			[competitivePipeline("map", "mvm_decoy"), squad],
			[competitivePipeline("mission", null), squad],
			// A merc's own clears: the ones they played from the start.
			[competitivePipeline("player", ADA), own],
		] as const) {
			const [group] = stage(pipeline, "$group");
			expect(body(group, "$group")).toMatchObject({
				cleared: { $max: { $cond: [row, 1, 0] } },
				completed: { $max: { $cond: [own, 1, 0] } },
			});
			const facet = body(pipeline.at(-1), "$facet");
			const [overall] = facet.overall as Stage[];
			expect(body(overall, "$group").clears).toEqual({ $sum: "$cleared" });
		}
	});

	test("a clear needs a reported time to count for clear times", () => {
		const [fields] = stage(competitivePipeline("map", null), "$addFields");
		expect(body(fields, "$addFields").clearSeconds).toEqual({
			$cond: [
				{
					$and: [{ $eq: ["$completed", 1] }, { $gt: ["$durationSeconds", 0] }],
				},
				"$durationSeconds",
				null,
			],
		});
	});

	test("competitive lines are capped, most attempted first", () => {
		const [facet] = stage(competitivePipeline("player", ADA), "$facet");
		const branches = body(facet, "$facet") as Record<string, Stage[]>;
		expect(Object.keys(branches).sort()).toEqual([
			"maps",
			"missions",
			"overall",
		]);
		for (const name of ["maps", "missions"]) {
			expect(branches[name]).toContainEqual({
				$sort: { attempts: -1, _id: 1 },
			});
			expect(branches[name]).toContainEqual({
				$limit: COMPETITIVE_LINE_LIMIT,
			});
		}
	});

	test("totals keep Blitz and list missions only for one map", () => {
		const all = mapTotalsPipeline(null);
		expect(all[0]).toEqual({ $match: { invalid: { $ne: true } } });
		const [allFacet] = stage(all, "$facet");
		expect(Object.keys(body(allFacet, "$facet")).sort()).toEqual([
			"mapMercs",
			"maps",
			"overall",
			"overallMercs",
		]);
		expect(
			(body(allFacet, "$facet") as Record<string, Stage[]>).maps
		).toContainEqual({
			$limit: MAP_TOTALS_LIMIT,
		});

		const one = mapTotalsPipeline("mvm_decoy");
		expect(one[0]).toEqual({
			$match: { invalid: { $ne: true }, map: "mvm_decoy" },
		});
		const [oneFacet] = stage(one, "$facet");
		expect(Object.keys(body(oneFacet, "$facet"))).toContain("missions");
		expect(Object.keys(body(oneFacet, "$facet"))).toContain("missionMercs");
	});
});

describe("competitive answer", () => {
	test("shapes the facet into lines with ratios and whole seconds", () => {
		const answer = shapeCompetitive(
			{
				maps: [
					{
						_id: "mvm_decoy",
						attempts: 4,
						averageClearSeconds: 1234.6,
						bestClearSeconds: 1100,
						clears: 3,
					},
				],
				missions: [
					{
						_id: "mvm_decoy_advanced-pop",
						attempts: 3,
						averageClearSeconds: 1200.4,
						bestClearSeconds: 1100,
						clears: 2,
						map: "mvm_decoy",
					},
					{ _id: "", attempts: 1, clears: 1 },
					"not a row",
				],
				overall: [
					{
						_id: null,
						attempts: 4,
						averageClearSeconds: 1234.6,
						bestClearSeconds: 1100,
						clears: 3,
					},
				],
			},
			"map",
			"mvm_decoy",
			NOW
		);
		expect(answer).toEqual({
			generatedAt: NOW.toISOString(),
			id: "mvm_decoy",
			maps: [
				{
					attempts: 4,
					averageClearSeconds: 1235,
					bestClearSeconds: 1100,
					clears: 3,
					key: "mvm_decoy",
					map: "mvm_decoy",
					winRatio: 0.75,
				},
			],
			missions: [
				{
					attempts: 3,
					averageClearSeconds: 1200,
					bestClearSeconds: 1100,
					clears: 2,
					key: "mvm_decoy_advanced-pop",
					map: "mvm_decoy",
					winRatio: 0.667,
				},
			],
			overall: {
				attempts: 4,
				averageClearSeconds: 1235,
				bestClearSeconds: 1100,
				clears: 3,
				key: "all",
				map: null,
				winRatio: 0.75,
			},
			scope: "map",
		});
	});

	test("no runs reads as zero attempts and no times", () => {
		const answer = shapeCompetitive(
			{ maps: [], missions: [], overall: [] },
			"player",
			ADA,
			NOW
		);
		expect(answer.overall).toEqual({
			attempts: 0,
			averageClearSeconds: null,
			bestClearSeconds: null,
			clears: 0,
			key: "all",
			map: null,
			winRatio: 0,
		});
		expect(shapeCompetitive(undefined, "map", null, NOW).maps).toEqual([]);
	});

	test("a line without clears has no clear times, and clears never pass attempts", () => {
		expect(
			competitiveLine(
				{ attempts: 2, averageClearSeconds: 900, clears: 0 },
				"x",
				null
			)
		).toMatchObject({ averageClearSeconds: null, bestClearSeconds: null });
		expect(
			competitiveLine({ attempts: 2, clears: 5 }, "x", null)
		).toMatchObject({ clears: 2, winRatio: 1 });
		expect(
			competitiveLine({ attempts: -3, clears: Number.NaN }, "x", null)
		).toMatchObject({ attempts: 0, clears: 0, winRatio: 0 });
	});
});

describe("map totals", () => {
	const lastPlayed = new Date("2026-11-29T20:00:00.000Z");

	test("the board joins each map with its merc count", () => {
		const board = shapeMapTotalsBoard(
			{
				mapMercs: [
					{ _id: "mvm_decoy", mercs: 5 },
					{ _id: "mvm_coaltown", mercs: 2 },
				],
				maps: [
					{
						_id: "mvm_decoy",
						clears: 3,
						lastPlayedAt: lastPlayed,
						robotsDestroyed: 4210,
						runs: 4,
						wavesCleared: 26,
					},
					{
						_id: "mvm_mannworks",
						clears: 0,
						lastPlayedAt: null,
						robotsDestroyed: 80,
						runs: 1,
						wavesCleared: 0,
					},
				],
				overall: [
					{
						_id: null,
						clears: 3,
						lastPlayedAt: lastPlayed,
						mercSeconds: 7200.6,
						robotsDestroyed: 4290,
						runs: 5,
						wavesCleared: 26,
					},
				],
				overallMercs: [{ mercs: 6 }],
			},
			NOW
		);
		expect(board.generatedAt).toBe(NOW.toISOString());
		expect(board.total).toEqual({
			clears: 3,
			lastPlayedAt: lastPlayed.toISOString(),
			mercSeconds: 7200,
			robotsDestroyed: 4290,
			runs: 5,
			tanksDestroyed: null,
			uniqueMercs: 6,
			wavesCleared: 26,
		});
		expect(board.maps).toEqual([
			{
				clears: 3,
				lastPlayedAt: lastPlayed.toISOString(),
				map: "mvm_decoy",
				robotsDestroyed: 4210,
				runs: 4,
				mercSeconds: 0,
				tanksDestroyed: null,
				uniqueMercs: 5,
				wavesCleared: 26,
			},
			{
				clears: 0,
				lastPlayedAt: null,
				map: "mvm_mannworks",
				robotsDestroyed: 80,
				runs: 1,
				mercSeconds: 0,
				tanksDestroyed: null,
				uniqueMercs: 0,
				wavesCleared: 0,
			},
		]);
	});

	test("an empty collection reads as zeros", () => {
		const board = shapeMapTotalsBoard({ overall: [], overallMercs: [] }, NOW);
		expect(board.maps).toEqual([]);
		expect(board.total).toMatchObject({ runs: 0, uniqueMercs: 0 });
		const sheet = shapeMapTotalsSheet(undefined, "mvm_decoy", NOW);
		expect(sheet.map).toMatchObject({ map: "mvm_decoy", runs: 0 });
		expect(sheet.missions).toEqual([]);
	});

	test("a map's sheet lists its missions with their own mercs", () => {
		const sheet = shapeMapTotalsSheet(
			{
				missionMercs: [{ _id: "mvm_decoy_advanced-pop", mercs: 4 }],
				missions: [
					{
						_id: "mvm_decoy_advanced-pop",
						clears: 2,
						lastPlayedAt: lastPlayed.toISOString(),
						robotsDestroyed: 3000,
						runs: 3,
						wavesCleared: 19,
					},
				],
				overall: [
					{
						_id: null,
						clears: 2,
						lastPlayedAt: lastPlayed,
						robotsDestroyed: 3000,
						runs: 3,
						wavesCleared: 19,
					},
				],
				overallMercs: [{ mercs: 4 }],
			},
			"mvm_decoy",
			NOW
		);
		expect(sheet.map).toMatchObject({
			map: "mvm_decoy",
			runs: 3,
			uniqueMercs: 4,
		});
		expect(sheet.missions).toEqual([
			{
				clears: 2,
				lastPlayedAt: lastPlayed.toISOString(),
				mission: "mvm_decoy_advanced-pop",
				robotsDestroyed: 3000,
				runs: 3,
				mercSeconds: 0,
				tanksDestroyed: null,
				uniqueMercs: 4,
				wavesCleared: 19,
			},
		]);
	});
});

describe("ttl cache", () => {
	test("keeps an answer until it expires", () => {
		const cache = new TtlCache<string>(60_000, 4);
		cache.set("a", "first", 1000);
		expect(cache.get("a", 60_999)).toBe("first");
		expect(cache.get("a", 61_000)).toBeUndefined();
		expect(cache.size).toBe(0);
	});

	test("drops the oldest key past its size", () => {
		const cache = new TtlCache<number>(60_000, 2);
		cache.set("a", 1, 0);
		cache.set("b", 2, 0);
		cache.set("c", 3, 0);
		expect(cache.get("a", 1)).toBeUndefined();
		expect(cache.get("b", 1)).toBe(2);
		expect(cache.get("c", 1)).toBe(3);
		expect(cache.size).toBe(2);
	});
});
