import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	BOSS_PICK,
	chainLinks,
	chainPoints,
	contractIcon,
	HOLD_MS,
	mapLayout,
	mapPath,
	mapSettled,
	pickedSpot,
	shownPick,
	wedgePoints,
} from "./contracker-map";

const PUBLIC = join(import.meta.dir, "..", "..", "..", "public");

describe("the ConTracker map", () => {
	test("every contract kind wears an icon that ships with the site", () => {
		for (const key of [
			"assists",
			"bombResets",
			"creditsCollected",
			"damage",
			"giantsKilled",
			"healing",
			"kills",
			"missionsCompleted",
			"revives",
			"robotsKilled",
			"sentryBustersDestroyed",
			"tanksDestroyed",
			"wavesCleared",
			"somethingNew",
		]) {
			expect(existsSync(join(PUBLIC, contractIcon(key)))).toBe(true);
		}
	});

	test("an unknown kind falls back to the map icon", () => {
		expect(contractIcon("somethingNew")).toContain("icon-maps");
	});

	test("the boss sits on top, the daily chain under it, weekly below", () => {
		const layout = mapLayout(3, 7, true);
		expect(layout.boss).toEqual({ x: 50, y: 13 });
		expect(layout.daily.map((spot) => spot.x)).toEqual([24, 50, 76]);
		const dailyRow = layout.daily[0]?.y ?? 0;
		for (const spot of layout.weekly) {
			expect(spot.y).toBeGreaterThan(dailyRow);
		}
	});

	test("the weekly chain zigzags so neighbours never overlap", () => {
		const { weekly } = mapLayout(3, 7, true);
		expect(weekly).toHaveLength(7);
		for (let index = 1; index < weekly.length; index++) {
			expect(weekly[index]?.y).not.toBe(weekly[index - 1]?.y);
			expect(weekly[index]?.x ?? 0).toBeGreaterThan(weekly[index - 1]?.x ?? 0);
		}
	});

	test("the upper row of the zigzag wears its names above the nodes", () => {
		const { daily, weekly } = mapLayout(3, 4, true);
		expect(weekly.map((spot) => spot.name)).toEqual([
			"above",
			undefined,
			"above",
			undefined,
		]);
		expect(daily.every((spot) => spot.name === undefined)).toBe(true);
	});

	test("without a boss the chains move up and nothing is left on top", () => {
		const layout = mapLayout(3, 5, false);
		expect(layout.boss).toBeNull();
		expect(layout.daily[0]?.y).toBeLessThan(
			mapLayout(3, 5, true).daily[0]?.y ?? 0
		);
	});

	test("one node sits in the middle, none leaves nothing", () => {
		expect(mapLayout(1, 0, false).daily).toEqual([{ x: 50, y: 20 }]);
		expect(mapLayout(0, 0, false).weekly).toEqual([]);
	});

	test("a chain's points are the nodes in order", () => {
		expect(
			chainPoints([
				{ x: 1, y: 2 },
				{ x: 3, y: 4 },
			])
		).toBe("1,2 3,4");
	});

	test("a chain has one link fewer than nodes, each to the next node", () => {
		expect(
			chainLinks([
				{ x: 10, y: 20 },
				{ x: 30, y: 50 },
				{ x: 60, y: 40 },
			])
		).toEqual([
			{ dx: 20, dy: 30, x: 10, y: 20 },
			{ dx: 30, dy: -10, x: 30, y: 50 },
		]);
		expect(chainLinks([{ x: 50, y: 22 }])).toEqual([]);
		expect(chainLinks([])).toEqual([]);
	});

	test("the wedge starts on the picked node, whichever chain holds it", () => {
		const layout = mapLayout(3, 2, true);
		const daily = ["d1", "d2", "d3"];
		const weekly = ["w1", "w2"];
		expect(pickedSpot(BOSS_PICK, daily, weekly, layout)).toEqual({
			x: 50,
			y: 13,
		});
		expect(pickedSpot("d3", daily, weekly, layout)).toEqual({ x: 76, y: 36 });
		expect(pickedSpot("w2", daily, weekly, layout)).toEqual({ x: 88, y: 88 });
		expect(pickedSpot("gone", daily, weekly, layout)).toBeNull();
		expect(
			pickedSpot(BOSS_PICK, daily, weekly, mapLayout(3, 2, false))
		).toBeNull();
	});

	test("the wedge runs level from its node to the card's edge", () => {
		expect(wedgePoints({ x: 76, y: 36 })).toBe("76,36 102.4,31 102.4,41");
		// The lowest row still meets the card on its straight edge.
		expect(wedgePoints({ x: 88, y: 88 })).toBe("88,88 102.4,81 102.4,91");
	});

	test("the path over the map is written the way the game writes it", () => {
		expect(mapPath("daily")).toBe(".\\root\\daily");
		expect(mapPath("boss")).toBe(".\\root\\boss");
	});
});

describe("when the ConTracker powers on", () => {
	test("not while the orders or the boss feed are still asked for", () => {
		expect(mapSettled("loading", "loading")).toBe(false);
		expect(mapSettled("ready", "loading")).toBe(false);
		expect(mapSettled("loading", "live")).toBe(false);
	});

	test("once both have answered, well or badly", () => {
		expect(mapSettled("ready", "live")).toBe(true);
		expect(mapSettled("ready", "offline")).toBe(true);
		expect(mapSettled("missing", "live")).toBe(true);
		expect(mapSettled("error", "offline")).toBe(true);
		expect(mapSettled("offline", "offline")).toBe(true);
	});

	test("a screen with no boss feed waits for the orders only", () => {
		expect(mapSettled("loading", null)).toBe(false);
		expect(mapSettled("ready", null)).toBe(true);
	});

	test("a slow feed holds the device for a moment, not for long", () => {
		expect(HOLD_MS).toBeGreaterThanOrEqual(1500);
		expect(HOLD_MS).toBeLessThanOrEqual(3000);
	});
});

describe("what the ConTracker shows", () => {
	const done = { done: true, id: "a" };
	const open = { done: false, id: "b" };

	test("the node you picked wins", () => {
		expect(shownPick("a", [done, open], true)).toBe(done);
	});

	test("the boss leads while a fight runs", () => {
		expect(shownPick(null, [done, open], true)).toBe(BOSS_PICK);
		expect(shownPick(BOSS_PICK, [done, open], true)).toBe(BOSS_PICK);
	});

	test("with no fight, the first contract not done", () => {
		expect(shownPick(null, [done, open], false)).toBe(open);
		expect(shownPick(BOSS_PICK, [done, open], false)).toBe(open);
		expect(shownPick(null, [done], false)).toBe(done);
	});

	test("nothing on the map shows nothing", () => {
		expect(shownPick(null, [], false)).toBeNull();
	});
});
