import { describe, expect, test } from "bun:test";

import { filterShows, openFilters } from "./achievements-filters";

const fresh = { next: 10, tier: -1 };
const started = { next: 50, tier: 0 };
const done = { next: null, tier: 3 };

function ids(states: readonly { next: number | null; tier: number }[]) {
	return openFilters(states).map(([id]) => id);
}

describe("achievement filters", () => {
	test("a merc with no coin struck gets no chips: Struck would be empty", () => {
		expect(ids([fresh, fresh])).toEqual([]);
	});

	test("a chip that shows every coin is Everything again and drops", () => {
		expect(ids([fresh, started])).toEqual(["all", "struck"]);
	});

	test("every coin Australium: nothing to choose, no chips", () => {
		expect(ids([done, done])).toEqual([]);
	});

	test("a mixed case shows every chip", () => {
		expect(ids([fresh, started, done])).toEqual(["all", "struck", "progress"]);
	});

	test("no coins, no chips", () => {
		expect(ids([])).toEqual([]);
	});

	test("every open chip shows some coins but not all", () => {
		const states = [fresh, started, done, fresh];
		for (const [id] of openFilters(states)) {
			if (id === "all") {
				continue;
			}
			const shown = states.filter((state) => filterShows(id, state));
			expect(shown.length).toBeGreaterThan(0);
			expect(shown.length).toBeLessThan(states.length);
		}
	});
});
