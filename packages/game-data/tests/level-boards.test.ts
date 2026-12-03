import { describe, expect, test } from "bun:test";

import {
	classXpForLevel,
	isLevelBoardScope,
	type LevelBoardMerc,
	LEVEL_BOARD_SIZE,
	levelBoard,
	parseLevelBoard,
	weaponMainCounter,
} from "../src/index";

const mercs: LevelBoardMerc[] = [
	{
		classSeconds: { pyro: 7200 },
		classXp: { pyro: classXpForLevel(20) + 10, medic: 500 },
		displayName: "Ash",
		masteryRanks: { pyro: 5 },
		steamId: "76561198000000001",
		weaponCounts: {
			"flame-thrower": { kills: 900 },
			medigun: {},
			shotgun: { kills: 5 },
		},
	},
	{
		classXp: { pyro: classXpForLevel(20) + 20, heavy: classXpForLevel(30) },
		displayName: "Bea",
		steamId: "76561198000000002",
		weaponCounts: {
			"flame-thrower": { kills: 100 },
			"medi-gun": { charges: 3, healing: 90_000 },
		},
	},
	{ displayName: "Nobody", steamId: "76561198000000003" },
];

describe("level boards", () => {
	test("scopes", () => {
		expect(isLevelBoardScope("weapon")).toBe(true);
		expect(isLevelBoardScope("career")).toBe(false);
	});

	test("a class board ranks by level, then XP, and shows mastery and play time", () => {
		const board = levelBoard("class", { classId: "pyro" }, mercs) ?? [];
		expect(
			board.map((entry) => [entry.rank, entry.displayName, entry.value])
		).toEqual([
			[1, "Bea", 20],
			[2, "Ash", 20],
		]);
		expect(board[1]).toMatchObject({
			masteryRank: 5,
			seconds: 7200,
			unit: "level",
		});
		expect(levelBoard("class", { classId: "robot" }, mercs)).toBeNull();
	});

	test("all classes add the class levels up; mercs with no XP are left off", () => {
		const board = levelBoard("classes", {}, mercs) ?? [];
		expect(board.map((entry) => entry.displayName)).toEqual(["Bea", "Ash"]);
		expect(board[0]).toMatchObject({ unit: "levels", value: 20 + 30 + 7 });
	});

	test("a weapon board shows the Strange rank and the main count", () => {
		const board =
			levelBoard("weapon", { weaponId: "flame-thrower" }, mercs) ?? [];
		expect(board[0]).toMatchObject({
			displayName: "Ash",
			mainCount: 900,
			mainCounter: "kills",
		});
		expect(board[0]?.strange).toBeTruthy();
		expect(weaponMainCounter("medi-gun")).toBe("healing");
		expect(levelBoard("weapon", { weaponId: "nope" }, mercs)).toBeNull();
	});

	test("the Quartermaster board adds a class's weapon levels", () => {
		const board = levelBoard("quartermaster", { classId: "pyro" }, mercs) ?? [];
		expect(board.map((entry) => entry.displayName)).toEqual(["Ash", "Bea"]);
		expect(board[0]?.value).toBeGreaterThan(board[1]?.value ?? 0);
	});

	test("boards stop at the board size and read back the same", () => {
		const many = Array.from({ length: LEVEL_BOARD_SIZE + 5 }, (_, index) => ({
			classXp: { scout: 1000 + index },
			displayName: `Merc ${index}`,
			steamId: `7656119800000${String(index).padStart(4, "0")}`,
		}));
		const board = levelBoard("class", { classId: "scout" }, many) ?? [];
		expect(board).toHaveLength(LEVEL_BOARD_SIZE);
		expect(
			parseLevelBoard(JSON.parse(JSON.stringify({ entries: board })))
		).toEqual(board);
		expect(parseLevelBoard({ entries: [{ displayName: 1 }] })).toEqual([]);
		expect(parseLevelBoard(null)).toEqual([]);
	});
});
