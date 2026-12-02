import { describe, expect, test } from "bun:test";

import {
	cleanShowcase,
	parseShowcaseKey,
	SHOWCASE_SLOTS,
	showcaseKey,
} from "../src/index";

describe("showcase", () => {
	test("keys read back to the same item", () => {
		for (const key of [
			"coin:tank-buster:3",
			"medal:Giant Slayer",
			"grade:26",
			"robot:captain-punch",
			"stamp:mvm_ghost_town",
			"mastery:pyro:5",
			"collector:15",
			"spell:healing_aura",
		]) {
			const item = parseShowcaseKey(key);
			expect(item).not.toBeNull();
			if (item) expect(showcaseKey(item)).toBe(key);
		}
	});

	test("bad keys are refused", () => {
		for (const key of [
			"coin:tank-buster:4",
			"mastery:pyro:0",
			"nope:1",
			"robot:",
			"collector:99",
			"medal:<script>",
		]) {
			expect(parseShowcaseKey(key)).toBeNull();
		}
	});

	test("a showcase holds six, no repeats", () => {
		const many = [
			"robot:a",
			"robot:a",
			"robot:b",
			"robot:c",
			"robot:d",
			"robot:e",
			"robot:f",
			"robot:g",
			5,
			"bad",
		];
		expect(cleanShowcase(many)).toEqual([
			"robot:a",
			"robot:b",
			"robot:c",
			"robot:d",
			"robot:e",
			"robot:f",
		]);
		expect(cleanShowcase(many)).toHaveLength(SHOWCASE_SLOTS);
	});
});
