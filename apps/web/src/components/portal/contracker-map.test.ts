import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import {
	BOSS_PICK,
	chainPoints,
	contractIcon,
	mapLayout,
	shownPick,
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
		expect(layout.boss).toEqual({ x: 50, y: 15 });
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

	test("without a boss the chains move up and nothing is left on top", () => {
		const layout = mapLayout(3, 5, false);
		expect(layout.boss).toBeNull();
		expect(layout.daily[0]?.y).toBeLessThan(
			mapLayout(3, 5, true).daily[0]?.y ?? 0
		);
	});

	test("one node sits in the middle, none leaves nothing", () => {
		expect(mapLayout(1, 0, false).daily).toEqual([{ x: 50, y: 22 }]);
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
