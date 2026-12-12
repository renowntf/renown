import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	chainLinks,
	chainPoints,
	contractIcon,
	HOLD_MS,
	mapLayout,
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

	test("the daily chain runs across the top, the weekly chain below", () => {
		const layout = mapLayout(3, 7);
		expect(Math.min(...layout.daily.map((spot) => spot.y))).toBeLessThan(25);
		const xs = layout.daily.map((spot) => spot.x);
		expect(xs).toEqual([...xs].sort((a, b) => a - b));
		const lowest = Math.max(...layout.daily.map((spot) => spot.y));
		for (const spot of layout.weekly) {
			expect(spot.y).toBeGreaterThan(lowest + 20);
		}
	});

	test("the daily chain stands at uneven heights, as the game's maps do", () => {
		const { daily } = mapLayout(3, 7);
		expect(new Set(daily.map((spot) => spot.y)).size).toBe(3);
	});

	test("the weekly chain zigzags so neighbours never overlap", () => {
		const { weekly } = mapLayout(3, 7);
		expect(weekly).toHaveLength(7);
		for (let index = 1; index < weekly.length; index++) {
			expect(weekly[index]?.y).not.toBe(weekly[index - 1]?.y);
			expect(weekly[index]?.x ?? 0).toBeGreaterThan(weekly[index - 1]?.x ?? 0);
		}
	});

	test("the upper row of the zigzag wears its names above the nodes", () => {
		const { daily, weekly } = mapLayout(3, 4);
		expect(weekly.map((spot) => spot.name)).toEqual([
			"above",
			undefined,
			"above",
			undefined,
		]);
		expect(daily.every((spot) => spot.name === undefined)).toBe(true);
	});

	test("the community goal has no place on the map", () => {
		expect(Object.keys(mapLayout(3, 5)).sort()).toEqual(["daily", "weekly"]);
	});

	test("one node sits in the middle, none leaves nothing", () => {
		expect(mapLayout(1, 0).daily).toEqual([{ x: 50, y: 20 }]);
		expect(mapLayout(0, 0).weekly).toEqual([]);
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
		const layout = mapLayout(3, 2);
		const daily = ["d1", "d2", "d3"];
		const weekly = ["w1", "w2"];
		expect(pickedSpot("d3", daily, weekly, layout)).toBe(
			layout.daily[2] ?? null
		);
		expect(pickedSpot("w2", daily, weekly, layout)).toBe(
			layout.weekly[1] ?? null
		);
		expect(pickedSpot("gone", daily, weekly, layout)).toBeNull();
	});

	test("the wedge runs level from its node to the card's edge", () => {
		expect(wedgePoints({ x: 76, y: 36 })).toBe("76,36 102.4,31 102.4,41");
		// The lowest row still meets the card on its straight edge.
		expect(wedgePoints({ x: 88, y: 88 })).toBe("88,88 102.4,81 102.4,91");
	});
});

describe("when the ConTracker powers on", () => {
	test("not while the orders are still asked for", () => {
		expect(mapSettled("loading")).toBe(false);
	});

	test("once the orders have answered, well or badly", () => {
		for (const status of ["ready", "missing", "error", "offline"]) {
			expect(mapSettled(status)).toBe(true);
		}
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
		expect(shownPick("a", [done, open])).toBe(done);
	});

	test("else the first contract not done, else the first", () => {
		expect(shownPick(null, [done, open])).toBe(open);
		expect(shownPick("gone", [done, open])).toBe(open);
		expect(shownPick(null, [done])).toBe(done);
	});

	test("nothing on the map shows nothing", () => {
		expect(shownPick(null, [])).toBeNull();
	});
});
