import { describe, expect, test } from "bun:test";

import {
	bonusXp,
	LEAVER_COOLDOWN_MS,
	leaverCooldownLine,
	leaverCooldownUntil,
	midRunLine,
	missingMercs,
	shortHandedPercent,
	shortHandedScaling,
} from "../src/short-handed";

const MIN = 60_000;
const HOUR = 60 * MIN;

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

describe("leaverCooldownUntil", () => {
	const now = 100 * HOUR;

	test("two leaves in a day: no cooldown", () => {
		expect(leaverCooldownUntil([now - 2 * HOUR, now - MIN], now)).toBeNull();
	});

	test("the third leave in a day closes the queue for 10 minutes", () => {
		const left = [now - 5 * HOUR, now - HOUR, now - 2 * MIN];
		expect(leaverCooldownUntil(left, now)).toBe(
			now - 2 * MIN + LEAVER_COOLDOWN_MS
		);
		expect(leaverCooldownLine(now + 8 * MIN, now)).toBe(
			"You left 3 runs in 24 hours. The queue opens again in 8 min."
		);
	});

	test("the cooldown ends, and old leaves fall out of the window", () => {
		const left = [now - 30 * HOUR, now - HOUR, now - 2 * MIN];
		expect(leaverCooldownUntil(left, now)).toBeNull();
		expect(
			leaverCooldownUntil([now - 3 * HOUR, now - 2 * HOUR, now - HOUR], now)
		).toBeNull();
	});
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
