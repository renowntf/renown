import { describe, expect, test } from "bun:test";

import {
	BOARD_KIND_IDS,
	type BoardKindId,
	type BoardKinds,
	kindsOfPage,
	NO_BOARD_KINDS,
	pageOpen,
} from "./board-kinds";
import {
	LEVEL_SCOPE_KINDS,
	openViews,
	pickerShown,
	pickShown,
	RECORDS_VIEWS,
	shownView,
} from "./board-views";
import { LEVEL_BOARD_SCOPES } from "./level-board-scopes";

// The views inside the pages follow their kinds, and the pages they sit on
// agree: a page is open exactly when one of its views is. The wall of maps
// is game data and always one of them.

function only(kind: BoardKindId): BoardKinds {
	return { ...NO_BOARD_KINDS, [kind]: true };
}

describe("the views of the pages", () => {
	test("zero rows: only the wall of maps, and Records opens on it", () => {
		expect(openViews(RECORDS_VIEWS, NO_BOARD_KINDS)).toEqual(["maps"]);
		expect(shownView(RECORDS_VIEWS, NO_BOARD_KINDS, "missions")).toBe("maps");
		expect(shownView(RECORDS_VIEWS, NO_BOARD_KINDS, "ranking")).toBe("maps");
	});

	test("one kind at a time: the hub is open exactly when one of its views is", () => {
		for (const kind of BOARD_KIND_IDS) {
			const kinds = only(kind);
			expect([kind, openViews(RECORDS_VIEWS, kinds).length > 0]).toEqual([
				kind,
				pageOpen("records", kinds),
			]);
		}
	});

	test("every kind of the hub has a view on it", () => {
		const records = new Set<string>(
			RECORDS_VIEWS.flatMap((view) => view.kinds)
		);
		expect([...records].sort()).toEqual([...kindsOfPage("records")].sort());
	});

	test("the view asked for, or the first open one", () => {
		const feed = only("timerFeed");
		// The feed alone: the Recent records view, not a Missions view that
		// would hold only its Latest records side board.
		expect(openViews(RECORDS_VIEWS, feed)).toEqual(["maps", "recent"]);
		expect(shownView(RECORDS_VIEWS, feed, "missions")).toBe("maps");
		expect(shownView(RECORDS_VIEWS, feed, "ranking")).toBe("maps");
		expect(shownView(RECORDS_VIEWS, feed, "recent")).toBe("recent");
		const gauntlet = only("gauntlet");
		expect(shownView(RECORDS_VIEWS, gauntlet, "gauntlet")).toBe("gauntlet");
		expect(shownView(RECORDS_VIEWS, gauntlet, "missions")).toBe("maps");
		const servers = only("servers");
		expect(shownView(RECORDS_VIEWS, servers, "leaderboards")).toBe(
			"leaderboards"
		);
		expect(openViews(RECORDS_VIEWS, servers)).toEqual([
			"maps",
			"leaderboards",
			"achievements",
		]);
	});

	test("the old Stats sub-tabs are hub views: Leaderboards, with map runs too", () => {
		expect(openViews(RECORDS_VIEWS, only("runs"))).toEqual([
			"maps",
			"leaderboards",
			"achievements",
		]);
		for (const kind of ["leaderboards", "weapons"] as const) {
			expect(openViews(RECORDS_VIEWS, only(kind))).toEqual([
				"maps",
				"leaderboards",
				"achievements",
			]);
		}
		expect(openViews(RECORDS_VIEWS, only("levels"))).toEqual([
			"maps",
			"leaderboards",
			"achievements",
			"classes",
		]);
	});

	test("the merc's own coins never open on a time alone", () => {
		expect(openViews(RECORDS_VIEWS, only("timer"))).toEqual([
			"missions",
			"maps",
			"ranking",
		]);
	});

	test("MvM stats open their own view and nothing else", () => {
		const mvm = only("mvmStats");
		expect(openViews(RECORDS_VIEWS, mvm)).toEqual([
			"maps",
			"mvm",
			"achievements",
		]);
		expect(shownView(RECORDS_VIEWS, mvm, "mvm")).toBe("mvm");
		expect(shownView(RECORDS_VIEWS, mvm, "leaderboards")).toBe("maps");
		expect(openViews(RECORDS_VIEWS, only("leaderboards"))).not.toContain("mvm");
	});

	test("the level boards read class levels or weapon levels", () => {
		for (const scope of LEVEL_BOARD_SCOPES) {
			expect(["levels", "weapons"]).toContain(LEVEL_SCOPE_KINDS[scope]);
		}
		expect(LEVEL_SCOPE_KINDS.class).toBe("levels");
		expect(LEVEL_SCOPE_KINDS.weapon).toBe("weapons");
	});

	test("a pick falls back to the first open option", () => {
		expect(pickShown(["career", "wave"], "career")).toBe("career");
		expect(pickShown(["career", "wave"], "season")).toBe("career");
		expect(pickShown([], "season")).toBeNull();
	});

	test("a picker shows with two options or more", () => {
		expect(pickerShown([])).toBe(false);
		expect(pickerShown(["season"])).toBe(false);
		expect(pickerShown(["season", "career"])).toBe(true);
	});
});
