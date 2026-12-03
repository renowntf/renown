import { describe, expect, test } from "bun:test";

import {
	afterMissedDay,
	DUTY_CARD_DAYS,
	DUTY_PUNCH_XP,
	DUTY_STREAK_REWARDS,
	dutyDay,
	dutyMarks,
	dutyPunchXp,
	nextDutyReward,
} from "../src/index";

describe("daily duty", () => {
	test("star days sit on the card and are in order", () => {
		const days = DUTY_STREAK_REWARDS.map((entry) => entry.day);
		expect(days).toEqual([...days].sort((a, b) => a - b));
		expect(days.every((day) => day >= 1 && day <= DUTY_CARD_DAYS)).toBe(true);
		expect(dutyMarks()[7]).toBe("2x XP");
	});

	test("marks are short enough to print under a star", () => {
		for (const entry of DUTY_STREAK_REWARDS) {
			expect(entry.mark.length).toBeLessThanOrEqual(10);
		}
	});

	test("the next star counts down and wraps onto the next card", () => {
		expect(nextDutyReward(0)).toEqual({
			daysLeft: 3,
			// biome-ignore lint/style/noNonNullAssertion: the card has rewards
			reward: DUTY_STREAK_REWARDS[0]!,
		});
		expect(nextDutyReward(5)?.reward.day).toBe(7);
		expect(nextDutyReward(5)?.daysLeft).toBe(2);
		expect(nextDutyReward(30)?.reward.day).toBe(3);
		expect(nextDutyReward(30)?.daysLeft).toBe(3);
		expect(nextDutyReward(31)?.daysLeft).toBe(2);
	});

	test("a punch pays the daily XP, plus a star's XP on its day", () => {
		expect(dutyPunchXp(1)).toBe(DUTY_PUNCH_XP);
		expect(dutyPunchXp(14)).toBe(DUTY_PUNCH_XP + 1000);
		expect(dutyPunchXp(44)).toBe(DUTY_PUNCH_XP + 1000);
		expect(dutyPunchXp(0)).toBe(DUTY_PUNCH_XP);
	});

	test("a missed day spends a Late Slip or starts over", () => {
		expect(afterMissedDay(12, 1)).toEqual({ slips: 0, streak: 12 });
		expect(afterMissedDay(12, 0)).toEqual({ slips: 0, streak: 0 });
		expect(afterMissedDay(0, 2)).toEqual({ slips: 2, streak: 0 });
	});

	test("days turn over at midnight UTC", () => {
		expect(dutyDay(new Date("2026-11-29T23:59:59Z"))).toBe(
			dutyDay(new Date("2026-11-29T00:00:00Z"))
		);
		expect(dutyDay(new Date("2026-11-30T00:00:00Z"))).toBe(
			dutyDay(new Date("2026-11-29T00:00:00Z")) + 1
		);
	});

	test("the first week holds something useful, not only XP", () => {
		const week = DUTY_STREAK_REWARDS.filter((entry) => entry.day <= 7);
		expect(week.map((entry) => entry.kind)).toEqual([
			"metal",
			"reroll",
			"boost",
		]);
		for (const entry of DUTY_STREAK_REWARDS) {
			expect(entry.what.length).toBeGreaterThan(10);
			expect(entry.name.length).toBeGreaterThan(3);
		}
	});

	test("no reward is a combat item", () => {
		for (const entry of DUTY_STREAK_REWARDS) {
			expect(entry.reward).not.toMatch(/damage|health|ammo|spell|crit/i);
		}
	});
});
