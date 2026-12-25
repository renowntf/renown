import { describe, expect, test } from "bun:test";
import { BATTLE_PASS_THEME_IDS, FREE_PASS_ITEMS } from "@renown/game-data";

import { passStampsChapter } from "./collector-book-pass-stamps";

// renown#340: a stamp claimed on the season pass says it is "for the
// Collector's Book", and the Book had no page for it.

const HOLLY = "pass-smissmas-stamp-holly";

describe("pass stamps", () => {
	test("every stamp of every theme has a mount with its picture", () => {
		const { sets } = passStampsChapter(new Set());
		expect(sets).toHaveLength(BATTLE_PASS_THEME_IDS.length);
		const items = sets.flatMap((set) => set.items);
		expect(items).toHaveLength(
			FREE_PASS_ITEMS.filter(({ reward }) => reward.kind === "stamp").length
		);
		expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
		for (const item of items) {
			expect(item.image).toStartWith("/assets/");
			expect(item.owned).toBe(false);
			expect(item.points).toBe(0);
			expect(item.how).not.toContain("the The");
		}
	});

	test("a claimed stamp is collected, and only that one", () => {
		const items = passStampsChapter(new Set([HOLLY])).sets.flatMap(
			(set) => set.items
		);
		expect(items.filter((item) => item.owned).map((item) => item.id)).toEqual([
			HOLLY,
		]);
	});

	test("the running pass's theme comes first, its numbers unchanged", () => {
		const base = passStampsChapter(new Set());
		const december = passStampsChapter(new Set(), "smissmas");
		expect(december.sets[0]?.title).toBe("Smissmas");
		expect(december.sets).toHaveLength(base.sets.length);
		expect(december.sets[0]).toEqual(
			base.sets.find((set) => set.title === "Smissmas") as never
		);
	});
});
