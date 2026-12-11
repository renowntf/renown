import { describe, expect, test } from "bun:test";

import {
	afterMissedDay,
	DUTY_CARD_DAYS,
	DUTY_PUNCH_BARS,
	DUTY_PUNCH_XP,
	DUTY_STREAK_REWARDS,
	dutyDay,
	dutyDayBarsWith,
	dutyMarksWith,
	dutyPunchXp,
	dutyStreakRewardsWith,
	effectiveTunables,
	nextDutyRewardWith,
} from "../src/index";

describe("daily duty", () => {
	test("star days sit on the card and are in order", () => {
		const days = DUTY_STREAK_REWARDS.map((entry) => entry.day);
		expect(days).toEqual([...days].sort((a, b) => a - b));
		expect(days.every((day) => day >= 1 && day <= DUTY_CARD_DAYS)).toBe(true);
		expect(dutyMarksWith()[7]).toBe("2x XP");
	});

	test("marks are short enough to print under a star", () => {
		for (const entry of DUTY_STREAK_REWARDS) {
			expect(entry.mark.length).toBeLessThanOrEqual(10);
		}
	});

	test("the next star counts down and wraps onto the next card", () => {
		expect(nextDutyRewardWith(0)).toEqual({
			daysLeft: 3,
			// biome-ignore lint/style/noNonNullAssertion: the card has rewards
			reward: dutyStreakRewardsWith()[0]!,
		});
		expect(nextDutyRewardWith(5)?.reward.day).toBe(7);
		expect(nextDutyRewardWith(5)?.daysLeft).toBe(2);
		expect(nextDutyRewardWith(30)?.reward.day).toBe(3);
		expect(nextDutyRewardWith(30)?.daysLeft).toBe(3);
		expect(nextDutyRewardWith(31)?.daysLeft).toBe(2);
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
			"bars",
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

/** Day of the card to the bars its punch pays, with the default tunables. */
const DAY_BARS: Record<number, number> = Object.fromEntries(
	Array.from({ length: DUTY_CARD_DAYS }, (_, slot) => [slot + 1, 1])
);
DAY_BARS[3] = 4;
DAY_BARS[21] = 19;

describe("daily duty bars", () => {
	test("every day of the card pays the day's bar, and a bar star its own on top", () => {
		for (let day = 1; day <= DUTY_CARD_DAYS; day++) {
			const bars = dutyDayBarsWith(day);
			expect(bars.daily).toBe(DUTY_PUNCH_BARS);
			expect(bars.total).toBe(DAY_BARS[day] ?? -1);
			expect(bars.total).toBe(bars.daily + bars.star);
		}
		expect(dutyDayBarsWith(3)).toEqual({ daily: 1, star: 3, total: 4 });
		expect(dutyDayBarsWith(21)).toEqual({ daily: 1, star: 18, total: 19 });
		// The next card pays the same days again.
		expect(dutyDayBarsWith(33).total).toBe(4);
		expect(dutyDayBarsWith(51).total).toBe(19);
	});

	test("a bar star prints the day's total, not only its own bars", () => {
		const marks = dutyMarksWith();
		expect(marks[3]).toBe("4 bars");
		expect(marks[21]).toBe("19 bars");
		expect(nextDutyRewardWith(2)?.reward.reward).toBe("4 Australium bars");
		expect(nextDutyRewardWith(20)?.reward.reward).toBe("19 Australium bars");
	});

	test("the admin's tunables move the total with them", () => {
		const values = effectiveTunables({
			tunables: {
				dailyDuty: { punchBars: 2 },
				streakRewards: { barsDay: 4 },
			},
		});
		expect(dutyDayBarsWith(1, values).total).toBe(2);
		expect(dutyDayBarsWith(3, values).total).toBe(2);
		expect(dutyDayBarsWith(4, values)).toEqual({ daily: 2, star: 3, total: 5 });
		expect(dutyMarksWith(values)[4]).toBe("5 bars");
		const none = effectiveTunables({ tunables: { dailyDuty: { punchBars: 0 } } });
		expect(dutyDayBarsWith(1, none).total).toBe(0);
		expect(dutyDayBarsWith(21, none).total).toBe(18);
	});
});
