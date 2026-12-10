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

	test("Struck shows once a coin is struck", () => {
		expect(ids([fresh, started])).toEqual(["all", "struck", "progress"]);
	});

	test("Still to go leaves once every coin is Australium", () => {
		expect(ids([done, done])).toEqual(["all", "struck"]);
	});

	test("no coins, no chips", () => {
		expect(ids([])).toEqual([]);
	});

	test("every open chip shows at least one coin", () => {
		const states = [fresh, started, done];
		for (const [id] of openFilters(states)) {
			expect(states.some((state) => filterShows(id, state))).toBe(true);
		}
	});
});
