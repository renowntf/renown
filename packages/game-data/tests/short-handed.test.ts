import { describe, expect, test } from "bun:test";

import {
	bonusXp,
	midRunLine,
	missingMercs,
	RECONNECT_GRACE_SECONDS,
	shortHandedPercent,
	shortHandedScaling,
} from "../src/short-handed";

describe("missingMercs", () => {
	test("counts the seats emptied since the team's peak", () => {
		expect(missingMercs(6, 6, 5)).toBe(1);
		expect(missingMercs(6, 6, 6)).toBe(0);
		expect(missingMercs(6, 6, 2)).toBe(4);
	});

	test("a team that started small is not short", () => {
		expect(missingMercs(6, 4, 4)).toBe(0);
	});

	test("the mode's team size caps the peak (Big Squad 7 to 10)", () => {
		expect(missingMercs(6, 8, 5)).toBe(1);
		expect(missingMercs(8, 8, 6)).toBe(2);
	});
});

describe("shortHandedScaling", () => {
	test("10 percent per missing merc, 30 at most", () => {
		expect(shortHandedPercent(0)).toBe(0);
		expect(shortHandedPercent(1)).toBe(10);
		expect(shortHandedPercent(3)).toBe(30);
		expect(shortHandedPercent(5)).toBe(30);
	});

	test("robots lose health, credits and XP gain", () => {
		expect(shortHandedScaling(2)).toEqual({
			creditsBonusPercent: 20,
			missing: 2,
			robotHealthPercent: -20,
			xpBonusPercent: 20,
		});
		expect(shortHandedScaling(0).robotHealthPercent).toBe(0);
	});

	test("bonus XP is rounded down", () => {
		expect(bonusXp(55, 25)).toBe(13);
		expect(bonusXp(55, 0)).toBe(0);
		expect(bonusXp(0, 30)).toBe(0);
	});
});

test("a crashed merc keeps their seat for 3 minutes", () => {
	expect(RECONNECT_GRACE_SECONDS).toBe(180);
});

describe("midRunLine", () => {
	test("names the wave and the Reinforcement bonus", () => {
		expect(midRunLine({ wave: 3, waves: 7 })).toBe(
			"Joining wave 3 of 7, Reinforcement +25% XP"
		);
		expect(midRunLine({ wave: 12, waves: 0 })).toBe(
			"Joining wave 12, Reinforcement +25% XP"
		);
	});
});
