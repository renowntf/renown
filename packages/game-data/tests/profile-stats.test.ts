import { describe, expect, test } from "bun:test";

import {
	cleanProfileStats,
	DEFAULT_PROFILE_STATS,
	isProfileStatKey,
	moveProfileStat,
	PROFILE_STAT_CHOICES,
	PROFILE_STAT_SLOTS,
	type ProfileStatSource,
	parseProfileStats,
	profileStatTiles,
	profileStatValue,
	STAT_CATALOG,
	type TimerPersonalBest,
	type TimerRankingRow,
} from "../src";

const best = (title: string, timeMs: number) =>
	({ title, timeMs }) as TimerPersonalBest;

const SOURCE: ProfileStatSource = {
	career: {
		damage: 2_500_000,
		giantsKilled: 0,
		missionsCompleted: 12,
		robotsKilled: 4321,
		timePlayedSeconds: 5400,
	},
	records: {
		personalBests: [best("Doe's Doom", 900_000), best("Cave-in", 754_321)],
		ranking: { place: 7, records: 2 } as TimerRankingRow,
		seasonRanking: null,
	},
};
const NOBODY: ProfileStatSource = {
	career: {},
	records: { personalBests: [], ranking: null, seasonRanking: null },
};

describe("profile stat picks", () => {
	test("every catalog stat and every record stat can be picked, once", () => {
		const ids = PROFILE_STAT_CHOICES.flatMap((group) =>
			group.stats.map((entry) => entry.id)
		);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.every(isProfileStatKey)).toBe(true);
		for (const entry of STAT_CATALOG) {
			expect(ids).toContain(entry.id);
		}
		expect(DEFAULT_PROFILE_STATS).toHaveLength(PROFILE_STAT_SLOTS);
		expect(DEFAULT_PROFILE_STATS.every(isProfileStatKey)).toBe(true);
	});

	test("unknown keys, doubles and a seventh pick fall away", () => {
		expect(
			cleanProfileStats([
				"damage",
				"nope",
				7,
				"damage",
				"kills",
				"assists",
				"rankAllTime",
				"healing",
				"revives",
				"deaths",
			])
		).toEqual([
			"damage",
			"kills",
			"assists",
			"rankAllTime",
			"healing",
			"revives",
		]);
		expect(cleanProfileStats(null)).toEqual([]);
	});

	test("a pick moves one place and stops at the ends", () => {
		const keys = ["damage", "kills", "healing"];
		expect(moveProfileStat(keys, 1, -1)).toEqual(["kills", "damage", "healing"]);
		expect(moveProfileStat(keys, 1, 1)).toEqual(["damage", "healing", "kills"]);
		expect(moveProfileStat(keys, 0, -1)).toEqual(keys);
		expect(moveProfileStat(keys, 2, 1)).toEqual(keys);
	});

	test("the public answer is read, a malformed one is not", () => {
		expect(parseProfileStats({ statDisplays: ["kills", "x"] })).toEqual([
			"kills",
		]);
		expect(parseProfileStats({ statDisplays: {} })).toBeNull();
		expect(parseProfileStats(null)).toBeNull();
	});
});

describe("profile stat tiles", () => {
	test("picks keep their order and read the live values", () => {
		expect(
			profileStatTiles(
				["bestMissionTime", "damage", "rankAllTime", "timePlayedSeconds"],
				SOURCE
			)
		).toEqual([
			{
				full: "Best mission time: 12:34.321 on Cave-in",
				key: "bestMissionTime",
				label: "Best time",
				value: "12:34.321",
			},
			{
				full: "Damage dealt to robots: 2,500,000",
				key: "damage",
				label: "Damage",
				value: "2.5M",
			},
			{
				full: "All-time rank: Rank 7",
				key: "rankAllTime",
				label: "All-time rank",
				value: "#7",
			},
			{
				full: "Time played: 1.5",
				key: "timePlayedSeconds",
				label: "Hours played",
				value: "1.5",
			},
		]);
	});

	test("a picked count shows at 0, a rank that is not there does not", () => {
		const keys = profileStatTiles(
			["giantsKilled", "rankSeason", "worldRecords"],
			SOURCE
		).map((tile) => `${tile.key} ${tile.value}`);
		expect(keys).toEqual(["giantsKilled 0", "worldRecords 2"]);
	});

	test("nothing picked: the default set, without empty tiles", () => {
		expect(profileStatTiles([], SOURCE).map((tile) => tile.key)).toEqual([
			"missionsCompleted",
			"robotsKilled",
			"damage",
		]);
		expect(profileStatTiles([], NOBODY)).toEqual([]);
		// Only picks with nothing to show: the default set stands in.
		expect(
			profileStatTiles(["rankSeason"], SOURCE).map((tile) => tile.key)
		).toEqual(["missionsCompleted", "robotsKilled", "damage"]);
	});

	test("stats that are not known yet give no made-up zero", () => {
		const waiting = { career: null, records: null };
		expect(profileStatTiles(["damage", "worldRecords"], waiting)).toEqual([]);
		expect(profileStatValue("nope", SOURCE)).toBeNull();
	});
});
