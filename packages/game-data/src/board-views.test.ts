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
	STATS_VIEWS,
	shownView,
	viewOpen,
} from "./board-views";
import { LEVEL_BOARD_SCOPES } from "./level-boards";

// The views inside the pages follow their kinds, and the pages they sit on
// agree: a page is open exactly when one of its views is.

function only(kind: BoardKindId): BoardKinds {
	return { ...NO_BOARD_KINDS, [kind]: true };
}

describe("the views of the pages", () => {
	test("zero rows: no view is open and nothing is shown", () => {
		expect(openViews(RECORDS_VIEWS, NO_BOARD_KINDS)).toEqual([]);
		expect(openViews(STATS_VIEWS, NO_BOARD_KINDS)).toEqual([]);
		expect(shownView(RECORDS_VIEWS, NO_BOARD_KINDS, "missions")).toBeNull();
		expect(shownView(STATS_VIEWS, NO_BOARD_KINDS, "boards")).toBeNull();
	});

	test("one kind at a time: a page is open exactly when one of its views is", () => {
		for (const kind of BOARD_KIND_IDS) {
			const kinds = only(kind);
			expect([kind, openViews(RECORDS_VIEWS, kinds).length > 0]).toEqual([
				kind,
				pageOpen("records", kinds),
			]);
			expect([kind, openViews(STATS_VIEWS, kinds).length > 0]).toEqual([
				kind,
				pageOpen("stats", kinds),
			]);
		}
	});

	test("every kind of a page has a view on it", () => {
		const records = new Set<string>(
			RECORDS_VIEWS.flatMap((view) => view.kinds)
		);
		expect([...records].sort()).toEqual([...kindsOfPage("records")].sort());
		const stats = new Set<string>(STATS_VIEWS.flatMap((view) => view.kinds));
		expect([...stats].sort()).toEqual([...kindsOfPage("stats")].sort());
	});

	test("the view asked for, or the first open one", () => {
		const feed = only("timerFeed");
		// The feed alone: the Recent records view, not a Missions view that
		// would hold only its Latest records side board.
		expect(openViews(RECORDS_VIEWS, feed)).toEqual(["recent"]);
		expect(shownView(RECORDS_VIEWS, feed, "missions")).toBe("recent");
		expect(shownView(RECORDS_VIEWS, feed, "ranking")).toBe("recent");
		expect(shownView(RECORDS_VIEWS, feed, "recent")).toBe("recent");
		const gauntlet = only("gauntlet");
		expect(shownView(RECORDS_VIEWS, gauntlet, "missions")).toBe("gauntlet");
		const servers = only("servers");
		expect(shownView(STATS_VIEWS, servers, "classes")).toBe("boards");
		expect(openViews(STATS_VIEWS, servers)).toEqual(["boards", "achievements"]);
	});

	test("Stats has no time trials or map wall: they live on Records", () => {
		expect(openViews(STATS_VIEWS, only("runs"))).toEqual([
			"boards",
			"achievements",
		]);
		for (const kind of ["timer", "timerFeed", "gauntlet"] as const) {
			expect(openViews(STATS_VIEWS, only(kind))).toEqual([]);
			expect(openViews(RECORDS_VIEWS, only(kind)).length).toBeGreaterThan(0);
		}
	});

	test("MvM stats open their own tab and Achievements, nothing on Records", () => {
		const mvm = only("mvmStats");
		expect(openViews(STATS_VIEWS, mvm)).toEqual(["mvm", "achievements"]);
		expect(shownView(STATS_VIEWS, mvm, "boards")).toBe("mvm");
		expect(openViews(RECORDS_VIEWS, mvm)).toEqual([]);
		expect(openViews(STATS_VIEWS, only("leaderboards"))).not.toContain("mvm");
	});

	test("Achievements shows with Stats, Classes with class levels", () => {
		for (const kind of BOARD_KIND_IDS) {
			const kinds = only(kind);
			const achievements = STATS_VIEWS.find((v) => v.id === "achievements");
			const classes = STATS_VIEWS.find((v) => v.id === "classes");
			expect(achievements && viewOpen(achievements, kinds)).toBe(
				pageOpen("stats", kinds)
			);
			expect(classes && viewOpen(classes, kinds)).toBe(kind === "levels");
		}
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
