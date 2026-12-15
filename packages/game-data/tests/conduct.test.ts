import { describe, expect, test } from "bun:test";

import {
	type ConductRecord,
	conductCooldownUntil,
	conductLadderMinutes,
	conductRefusalLine,
	cooldownWait,
	parseQueueConduct,
	queueConduct,
} from "../src/conduct";

// Queue conduct (conduct.ts). Example times only.

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 100 * HOUR;

function at(
	minutesAgo: number,
	kind: ConductRecord["kind"] = "left"
): ConductRecord {
	return { at: NOW - minutesAgo * MIN, kind };
}

describe("conductLadderMinutes", () => {
	test("a warning first, then 5, 15, 60 and 240 minutes, then 240 again", () => {
		expect([0, 1, 2, 3, 4, 5, 6, 9].map(conductLadderMinutes)).toEqual([
			0, 0, 5, 15, 60, 240, 240, 240,
		]);
	});
});

describe("conductCooldownUntil", () => {
	test("one offence is only a warning", () => {
		expect(conductCooldownUntil([at(1)], NOW)).toBeNull();
	});

	test("the second offence closes the queue for 5 minutes from it", () => {
		expect(conductCooldownUntil([at(60), at(2, "no_show")], NOW)).toBe(
			NOW + 3 * MIN
		);
	});

	test("the fourth closes it for an hour", () => {
		const records = [at(300), at(200, "declined"), at(100), at(10, "no_show")];
		expect(conductCooldownUntil(records, NOW)).toBe(NOW + 50 * MIN);
	});

	test("offences older than 24 hours no longer count", () => {
		expect(conductCooldownUntil([at(25 * 60), at(2)], NOW)).toBeNull();
	});

	test("a cooldown that ran out is over", () => {
		expect(conductCooldownUntil([at(60), at(30)], NOW)).toBeNull();
	});

	test("the order the records come in does not matter", () => {
		const records = [at(10, "no_show"), at(300), at(100), at(200)];
		expect(conductCooldownUntil(records, NOW)).toBe(NOW + 50 * MIN);
	});
});

describe("queueConduct", () => {
	test("a clean merc sees nothing", () => {
		expect(queueConduct([], NOW)).toEqual({
			cooldownUntil: null,
			line: null,
			nextCooldownMinutes: 0,
			offences: 0,
		});
	});

	test("after one offence the merc is warned what the next one costs", () => {
		expect(queueConduct([at(30, "no_show")], NOW)).toEqual({
			cooldownUntil: null,
			line: "You missed a match in the last 24 hours. Next time the queue closes for 5 min.",
			nextCooldownMinutes: 5,
			offences: 1,
		});
	});

	test("in a cooldown the merc is told why and for how long", () => {
		const conduct = queueConduct(
			[at(90), at(80), at(70), at(20, "no_show")],
			NOW
		);
		expect(conduct.cooldownUntil).toBe(new Date(NOW + 40 * MIN).toISOString());
		expect(conduct.line).toBe(
			"You left 3 runs mid-way and missed a match in the last 24 hours. The queue opens again in 40 min."
		);
		expect(conduct.nextCooldownMinutes).toBe(240);
	});

	test("declines and AFK have their own words", () => {
		const conduct = queueConduct(
			[at(50, "declined"), at(40, "declined"), at(1, "afk")],
			NOW
		);
		expect(conduct.line).toBe(
			"You left the queue after 2 found matches and went AFK in a run in the last 24 hours. The queue opens again in 14 min."
		);
	});
});

describe("parseQueueConduct", () => {
	test("a standing comes through whole", () => {
		const conduct = queueConduct([at(60), at(2, "no_show")], NOW);
		expect(parseQueueConduct(JSON.parse(JSON.stringify(conduct)))).toEqual(
			conduct
		);
	});

	test("a clean record, a missing field or junk is none", () => {
		expect(parseQueueConduct(queueConduct([], NOW))).toBeNull();
		expect(parseQueueConduct(undefined)).toBeNull();
		expect(parseQueueConduct("cooldown")).toBeNull();
	});

	test("a clean record says when leaving counts", () => {
		const clean = queueConduct([], NOW);
		expect(parseQueueConduct({ ...clean, counts: true })).toEqual({
			...clean,
			counts: true,
		});
		expect(parseQueueConduct({ ...clean, counts: "yes" })).toBeNull();
	});

	test("a bad time or count falls back instead of breaking", () => {
		expect(
			parseQueueConduct({
				cooldownUntil: "soon",
				line: "You missed a match in the last 24 hours.",
				nextCooldownMinutes: "5",
				offences: -2,
			})
		).toEqual({
			cooldownUntil: null,
			line: "You missed a match in the last 24 hours.",
			nextCooldownMinutes: 0,
			offences: 0,
		});
	});
});

describe("lines", () => {
	test("waits read in minutes, then hours", () => {
		expect(cooldownWait(NOW + 30_000, NOW)).toBe("1 min");
		expect(cooldownWait(NOW + 59 * MIN, NOW)).toBe("59 min");
		expect(cooldownWait(NOW + 60 * MIN, NOW)).toBe("1 h");
		expect(cooldownWait(NOW + 200 * MIN, NOW)).toBe("3 h 20 min");
	});

	test("a party is told which member holds it up", () => {
		expect(conductRefusalLine(NOW + 4 * MIN, NOW)).toBe(
			"You are in a queue cooldown for leaving or missing matches. The queue opens again in 4 min."
		);
		expect(conductRefusalLine(NOW + 4 * MIN, NOW, "Example Merc")).toBe(
			"Example Merc is in a queue cooldown for leaving or missing matches. The party can queue again in 4 min."
		);
	});
});
