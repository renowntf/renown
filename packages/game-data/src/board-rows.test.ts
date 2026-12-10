import { describe, expect, test } from "bun:test";
import { isLiveServer } from "./activity";
import {
	boardPickHasRows,
	levelBoardHasRows,
	NO_LEVEL_PICKS,
	parseBoardPicks,
	parseLevelPicks,
	parseMercPages,
	steamIdsOf,
} from "./board-answers";
import {
	classesWithPlay,
	hasRows,
	mapHasRuns,
	mapsWithRuns,
	missionHasTime,
	seasonHasTimes,
	summaryHasTime,
	timedSummaries,
} from "./board-rows";
import { buildLevelsAnswer, type LevelsInput } from "./levels-answer";
import { emptyRunTotals, type MapTotalsBoard } from "./run-stats";
import type { TimerIndex, TimerMissionSummary } from "./timer-api";

// One predicate per kind of row data: zero rows is no board, one row is a
// board. Nothing known yet counts as zero.

const MERC = "76561198000000001";

function summary(
	finishers: number,
	extra: Partial<TimerMissionSummary> = {}
): TimerMissionSummary {
	const row =
		finishers > 0
			? {
					finishedAt: "2026-12-08T00:00:00.000Z",
					gapMs: 0,
					place: 1,
					points: 100,
					runId: "srv:r1",
					splitsMs: [1000],
					squad: [],
					timeMs: 1000,
				}
			: null;
	return {
		finishers,
		mapId: "mvm_mannworks",
		missionId: "mvm_mannworks_adv",
		record: row,
		seasonRecord: null,
		title: "Mannworks",
		track: "mission",
		waves: 6,
		you: null,
		...extra,
	};
}

function index(...missions: TimerMissionSummary[]): TimerIndex {
	return { missions, seasonId: "s1" };
}

function maps(runs: number): MapTotalsBoard {
	return {
		generatedAt: "2026-12-08T00:00:00.000Z",
		maps: [{ ...emptyRunTotals(), map: "mvm_mannworks", runs }],
		total: { ...emptyRunTotals(), runs },
	};
}

function levels(extra: Partial<LevelsInput> = {}) {
	return buildLevelsAnswer({
		careerXp: 0,
		classSeconds: {},
		classXp: {},
		paid: [],
		seasonNumber: null,
		seasonOvertimeXp: 0,
		steamId: MERC,
		weaponCounts: {},
		...extra,
	});
}

describe("rows of a board", () => {
	test("a list or a count", () => {
		expect(hasRows([])).toBe(false);
		expect(hasRows(0)).toBe(false);
		expect(hasRows(null)).toBe(false);
		expect(hasRows(undefined)).toBe(false);
		expect(hasRows([{}])).toBe(true);
		expect(hasRows(1)).toBe(true);
	});

	test("maps: zero runs, one run", () => {
		expect(mapHasRuns(null, "mvm_mannworks")).toBe(false);
		expect(mapHasRuns(maps(0), "mvm_mannworks")).toBe(false);
		expect(mapsWithRuns(maps(0)).size).toBe(0);
		expect(mapHasRuns(maps(1), "mvm_mannworks")).toBe(true);
		expect(mapHasRuns(maps(1), "mvm_decoy")).toBe(false);
	});

	test("missions: zero times, one time", () => {
		expect(missionHasTime(null, "mvm_mannworks_adv")).toBe(false);
		expect(missionHasTime(index(summary(0)), "mvm_mannworks_adv")).toBe(false);
		expect(timedSummaries(index(summary(0)))).toEqual([]);
		expect(summaryHasTime(summary(1))).toBe(true);
		expect(missionHasTime(index(summary(1)), "mvm_mannworks_adv")).toBe(true);
		expect(
			missionHasTime(index(summary(1)), "mvm_mannworks_adv", "blitz")
		).toBe(false);
		expect(missionHasTime(index(summary(1)), "mvm_decoy_adv")).toBe(false);
	});

	test("classes: zero played, one played by XP or by time", () => {
		expect(classesWithPlay(null)).toEqual([]);
		expect(classesWithPlay(undefined)).toEqual([]);
		expect(levels().classes).toHaveLength(9);
		expect(classesWithPlay(levels().classes)).toEqual([]);
		expect(
			classesWithPlay(levels({ classXp: { pyro: 900 } }).classes).map(
				(entry) => entry.classId
			)
		).toEqual(["pyro"]);
		expect(
			classesWithPlay(levels({ classSeconds: { medic: 60 } }).classes).map(
				(entry) => entry.classId
			)
		).toEqual(["medic"]);
	});

	test("servers: none in a run, one in a run", () => {
		expect(isLiveServer({ status: "quiet" })).toBe(false);
		expect(isLiveServer({ status: "starting" })).toBe(false);
		expect(isLiveServer({ status: "live" })).toBe(true);
	});

	test("season times", () => {
		expect(seasonHasTimes(index(summary(1)))).toBe(false);
		const first = summary(1);
		expect(
			seasonHasTimes(index(summary(1, { seasonRecord: first.record })))
		).toBe(true);
	});
});

describe("the picker answers", () => {
	test("mercs: only Steam ids, each once", () => {
		expect(parseMercPages(null).mercs).toEqual([]);
		expect(parseMercPages({ mercs: [MERC, MERC, "x", 7] }).mercs).toEqual([
			MERC,
		]);
		expect(
			steamIdsOf(
				Array.from(
					{ length: 150 },
					(_, i) => `7656119800000${String(i).padStart(4, "0")}`
				)
			)
		).toHaveLength(100);
	});

	test("level boards: zero rows, one row", () => {
		expect(parseLevelPicks(null)).toEqual(NO_LEVEL_PICKS);
		for (const scope of ["class", "quartermaster", "weapon"] as const) {
			expect(levelBoardHasRows(NO_LEVEL_PICKS, scope)).toBe(false);
		}
		expect(levelBoardHasRows(NO_LEVEL_PICKS, "classes")).toBe(false);
		const picks = parseLevelPicks({
			class: ["pyro", "nobody"],
			classes: true,
			quartermaster: ["pyro"],
			weapon: ["flame-thrower", "no_such_weapon"],
		});
		expect(picks.class).toEqual(["pyro"]);
		expect(picks.weapon).toEqual(["flame-thrower"]);
		expect(levelBoardHasRows(picks, "class")).toBe(true);
		expect(levelBoardHasRows(picks, "class", "pyro")).toBe(true);
		expect(levelBoardHasRows(picks, "class", "scout")).toBe(false);
		expect(levelBoardHasRows(picks, "classes")).toBe(true);
	});

	test("mission boards: zero rows, one row", () => {
		const none = parseBoardPicks({ boards: [] });
		expect(boardPickHasRows(none, null, null)).toBe(false);
		const picks = parseBoardPicks({
			boards: [
				{ category: "solo", period: "all" },
				{ category: "nope", period: "all" },
				{ category: "any", period: "BAD PERIOD" },
			],
		});
		expect(picks.boards).toEqual([{ category: "solo", period: "all" }]);
		expect(boardPickHasRows(picks, "solo", "all")).toBe(true);
		expect(boardPickHasRows(picks, "solo", null)).toBe(true);
		expect(boardPickHasRows(picks, "duo", null)).toBe(false);
		expect(boardPickHasRows(picks, "solo", "s1")).toBe(false);
	});
});
