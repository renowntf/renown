import { describe, expect, test } from "bun:test";
import {
	type LevelBoardEntry,
	type LevelBoardMerc,
	levelBoard,
	parseLevelBoard,
	weaponsOfClass,
} from "@renown/game-data";
import type { HistoryLike } from "@renown/ui/lib/back-entry";

import {
	firstWeaponOf,
	LEVEL_BOARD_CHOICES,
	levelBoardDetail,
	levelBoardHref,
	levelBoardNote,
	levelBoardQuery,
	levelBoardRoute,
	levelBoardTitle,
	levelBoardValue,
	mainCountLine,
	masteryRankName,
	parseLevelBoardRoute,
	parseOpenBoard,
	searchWithBoard,
	writeOpenBoard,
} from "@/components/level-boards-view";

const mercs: readonly LevelBoardMerc[] = [
	{
		classSeconds: { pyro: 7200 },
		classXp: { pyro: 131_000, soldier: 2000 },
		displayName: "Gus",
		masteryRanks: { pyro: 5 },
		steamId: "76561198000000002",
		weaponCounts: {
			"direct-hit": { giants: 400, kills: 8620 },
			"medi-gun": { charges: 30, healing: 148_000 },
		},
	},
	{
		classSeconds: { pyro: 600 },
		classXp: { pyro: 5000 },
		displayName: "Sue",
		masteryRanks: { pyro: 2 },
		steamId: "76561198000000003",
		weaponCounts: { "direct-hit": { kills: 50 } },
	},
];

describe("routes", () => {
	test("offers the four level boards", () => {
		expect(LEVEL_BOARD_CHOICES.map((choice) => choice.id)).toEqual([
			"class",
			"classes",
			"weapon",
			"quartermaster",
		]);
	});

	test("reads a board from the address, filling in what is missing", () => {
		expect(parseLevelBoardRoute("?board=class&class=pyro")).toEqual({
			classId: "pyro",
			scope: "class",
			weaponId: null,
		});
		expect(parseLevelBoardRoute("")).toBeNull();
		expect(parseLevelBoardRoute("?board=season")).toBeNull();
		// An unknown class falls back to the Scout.
		expect(
			parseLevelBoardRoute("?board=quartermaster&class=robot")?.classId
		).toBe("scout");
		// A weapon alone picks its class.
		expect(parseLevelBoardRoute("?board=weapon&weapon=direct-hit")).toEqual({
			classId: "soldier",
			scope: "weapon",
			weaponId: "direct-hit",
		});
		// A weapon the class does not carry gives the class's first weapon.
		expect(levelBoardRoute("weapon", "medic", "direct-hit").weaponId).toBe(
			firstWeaponOf("medic")
		);
		expect(firstWeaponOf("medic")).toBe(weaponsOfClass("medic")[0]?.id ?? null);
	});

	test("writes the address and the API query", () => {
		const pyro = levelBoardRoute("class", "pyro");
		expect(levelBoardHref(pyro)).toBe(
			"/records?view=leaderboards&board=class&class=pyro"
		);
		expect(levelBoardQuery(pyro)).toBe("scope=class&class=pyro");
		expect(levelBoardHref(levelBoardRoute("classes", "pyro"))).toBe(
			"/records?view=leaderboards&board=classes"
		);
		expect(
			levelBoardQuery(levelBoardRoute("weapon", "soldier", "direct-hit"))
		).toBe("scope=weapon&weapon=direct-hit");
		expect(
			levelBoardHref(levelBoardRoute("weapon", "engineer", "shotgun"))
		).toBe(
			"/records?view=leaderboards&board=weapon&class=engineer&weapon=shotgun"
		);
		expect(levelBoardQuery(levelBoardRoute("quartermaster", "spy"))).toBe(
			"scope=quartermaster&class=spy"
		);
	});

	test("round-trips through the address", () => {
		const route = levelBoardRoute("weapon", "engineer", "shotgun");
		const href = levelBoardHref(route);
		expect(parseLevelBoardRoute(href.slice(href.indexOf("?")))).toEqual(route);
	});

	test("keeps other params when the board changes", () => {
		expect(
			searchWithBoard("?country=de&board=class&class=pyro", "season")
		).toBe("?country=de");
		expect(searchWithBoard("?country=de", levelBoardRoute("classes"))).toBe(
			"?country=de&board=classes"
		);
		expect(searchWithBoard("", "season")).toBe("");
	});

	test("the address holds the open leaderboard too", () => {
		for (const board of ["career", "mission", "season", "wave"] as const) {
			const search = searchWithBoard(
				"?view=leaderboards&region=europe&board=class&class=pyro",
				board
			);
			expect(parseOpenBoard(search)).toBe(board);
			expect(search).toContain("view=leaderboards&region=europe");
			expect(search).not.toContain("class=");
		}
		expect(parseOpenBoard("?view=leaderboards")).toBe("season");
		expect(parseOpenBoard("?board=season")).toBe("season");
		expect(parseOpenBoard("?board=nonsense")).toBe("season");
		expect(parseOpenBoard("?board=class&class=pyro")).toEqual(
			levelBoardRoute("class", "pyro")
		);
	});

	test("opening a board keeps what Back needs on the history entry", () => {
		const written: unknown[][] = [];
		const history: HistoryLike = {
			pushState: () => written.push(["a new entry"]),
			replaceState: (...entry) => written.push(entry),
			state: { __NA: true, rnKey: "k1" },
		};
		writeOpenBoard("career", history, {
			hash: "#top",
			pathname: "/records",
			search: "?view=leaderboards",
		});
		expect(written).toEqual([
			[{ rnKey: "k1" }, "", "/records?view=leaderboards&board=career#top"],
		]);
	});
});

describe("words", () => {
	test("names each board", () => {
		expect(levelBoardTitle(levelBoardRoute("class", "pyro"))).toBe(
			"Pyro level"
		);
		expect(levelBoardTitle(levelBoardRoute("classes"))).toBe("All classes");
		expect(levelBoardTitle(levelBoardRoute("quartermaster", "medic"))).toBe(
			"Medic Quartermaster"
		);
		expect(
			levelBoardTitle(levelBoardRoute("weapon", "soldier", "direct-hit"))
		).toBe("Direct Hit level");
		expect(levelBoardNote(levelBoardRoute("quartermaster", "medic"))).toContain(
			"Medic weapon"
		);
	});

	test("reads mastery ranks Recruit to Master", () => {
		expect(masteryRankName(0)).toBe("Unranked");
		expect(masteryRankName(undefined)).toBe("Unranked");
		expect(masteryRankName(1)).toBe("Recruit");
		expect(masteryRankName(5)).toBe("Master");
		expect(masteryRankName(9)).toBe("Master");
	});

	test("shows a class row's rank and time", () => {
		const route = levelBoardRoute("class", "pyro");
		const [first] = parseLevelBoard({
			entries: levelBoard("class", { classId: "pyro" }, mercs),
		});
		expect(first?.displayName).toBe("Gus");
		expect(first ? levelBoardValue(first) : null).toEqual({
			unit: "level",
			value: "50",
		});
		expect(first ? levelBoardDetail(first, route) : "").toBe("Master · 2 h");
	});

	test("shows a weapon row's Strange rank and main count", () => {
		const route = levelBoardRoute("weapon", "soldier", "direct-hit");
		const [first, second] = parseLevelBoard({
			entries: levelBoard("weapon", { weaponId: "direct-hit" }, mercs),
		});
		expect(first?.value).toBe(30);
		expect(first ? levelBoardDetail(first, route) : "").toBe(
			"Hale's Own · 8,620 kills"
		);
		expect(second?.displayName).toBe("Sue");
		const [medigun] = parseLevelBoard({
			entries: levelBoard("weapon", { weaponId: "medi-gun" }, mercs),
		});
		expect(medigun ? mainCountLine(medigun, "medic") : "").toBe("148K healing");
	});

	test("adds up levels on the summed boards", () => {
		const entry: LevelBoardEntry = {
			displayName: "Gus",
			rank: 1,
			steamId: "1",
			unit: "levels",
			value: 212,
			xp: 140_000,
		};
		expect(levelBoardValue(entry)).toEqual({ unit: "levels", value: "212" });
		expect(levelBoardDetail(entry, levelBoardRoute("classes"))).toBe("140K XP");
		expect(mainCountLine(entry)).toBe("");
	});
});
