import { describe, expect, test } from "bun:test";

import {
	COLLECTOR_MAX_LEVEL,
	collectorLevel,
	collectorLevelCost,
} from "../src/index";

describe("collector level", () => {
	test("each level costs 2 more than the last", () => {
		expect(collectorLevelCost(1)).toBe(10);
		expect(collectorLevelCost(2)).toBe(12);
		expect(collectorLevel(0)).toMatchObject({
			into: 0,
			level: 1,
			need: 10,
			title: null,
		});
		expect(collectorLevel(10)).toMatchObject({ into: 0, level: 2, need: 12 });
		expect(collectorLevel(21)).toMatchObject({ into: 11, level: 2 });
	});

	test("milestones give titles and the level stops at 50", () => {
		let points = 0;
		for (let level = 1; level < 5; level += 1)
			points += collectorLevelCost(level);
		expect(collectorLevel(points)).toMatchObject({
			level: 5,
			title: "Pack Rat",
		});
		const top = collectorLevel(1_000_000);
		expect(top).toMatchObject({
			level: COLLECTOR_MAX_LEVEL,
			milestone: null,
			need: 0,
			title: "Mann Co. Collector",
		});
	});
});
