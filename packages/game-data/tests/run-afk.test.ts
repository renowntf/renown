import { describe, expect, test } from "bun:test";

import { afkTimeText, runAfkOf, runAfkText } from "../src/run-afk";

// Example data only.

const wave = { counts: false, of: 120, seconds: 90, wave: 3 };
const afk = { counts: true, of: 660, seconds: 240, waves: [wave] };

describe("AFK time in a run", () => {
	test("reads what a run was stored with", () => {
		expect(runAfkOf(afk)).toEqual(afk);
		expect(
			runAfkOf({
				...afk,
				seconds: 9000,
				waves: [wave, { ...wave, seconds: 0 }, { ...wave, wave: 0 }, "no"],
			})
		).toEqual({ ...afk, seconds: 660 });
	});

	test("a run from before it, or with none, has nothing to show", () => {
		for (const value of [
			undefined,
			null,
			0,
			{},
			[],
			{ ...afk, seconds: 0 },
			{ ...afk, of: 0 },
		]) {
			expect(runAfkOf(value)).toBeNull();
		}
	});

	test("says how long, and what it cost", () => {
		expect(afkTimeText({ of: 120, seconds: 40 })).toBe("40 s of 2 min");
		expect(runAfkText({ ...afk, waves: [] })).toBe("AFK 4 min of 11 min");
		expect(runAfkText(afk)).toBe(
			"AFK 4 min of 11 min, wave 3 does not count for them"
		);
		expect(
			runAfkText({ ...afk, waves: [wave, { ...wave, wave: 5 }] }, "you")
		).toBe("AFK 4 min of 11 min, waves 3, 5 do not count for you");
		expect(runAfkText({ ...afk, counts: false })).toBe(
			"AFK 4 min of 11 min, does not count for them"
		);
	});
});
