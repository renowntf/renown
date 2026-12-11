import { describe, expect, test } from "bun:test";
import type { DailyDuty } from "@renown/game-data";
import {
	DEFAULT_TUNABLES,
	dutyDayBarsWith,
	effectiveTunables,
} from "@renown/game-data";

import {
	dutyDayPay,
	dutyHowLine,
	dutyNextLine,
	dutyPunchedLine,
	parseTunablesAnswer,
} from "./daily-duty-lines";

// The card's lines say what the API credits: a day's bars are the punch's
// bar and a bar star's together (game-data dutyDayBarsWith), so day 3 reads
// 4 bars and day 21 reads 19.

function card(streak: number, today: boolean): DailyDuty {
	return {
		best: streak,
		boostUntil: null,
		rerolls: 0,
		slips: 0,
		streak,
		today,
		todayBy: today ? "site" : null,
		total: streak,
	};
}

describe("daily duty lines", () => {
	test("day 3 shows the 4 bars it pays", () => {
		expect(dutyDayBarsWith(3).total).toBe(4);
		expect(dutyNextLine(card(2, false), DEFAULT_TUNABLES)).toBe(
			"Today's punch: 4 Australium bars"
		);
		expect(dutyNextLine(card(2, true), DEFAULT_TUNABLES)).toBe(
			"Tomorrow: 4 Australium bars"
		);
		expect(dutyNextLine(card(0, false), DEFAULT_TUNABLES)).toBe(
			"3 more: 4 Australium bars"
		);
		expect(dutyDayPay(3, DEFAULT_TUNABLES)).toBe("+100 XP · 4 Australium bars");
		expect(dutyPunchedLine(3, DEFAULT_TUNABLES)).toBe(
			"Punched in. +100 XP and 4 Australium bars"
		);
	});

	test("star day 21 shows its true total of 19 bars", () => {
		expect(dutyNextLine(card(20, false), DEFAULT_TUNABLES)).toBe(
			"Today's punch: 19 Australium bars"
		);
		expect(dutyDayPay(21, DEFAULT_TUNABLES)).toBe(
			"+100 XP · 19 Australium bars"
		);
		expect(dutyPunchedLine(51, DEFAULT_TUNABLES)).toBe(
			"Punched in. +100 XP and 19 Australium bars"
		);
	});

	test("a plain day and a star that pays something else", () => {
		expect(dutyDayPay(2, DEFAULT_TUNABLES)).toBe("+100 XP · 1 Australium bar");
		expect(dutyPunchedLine(2, DEFAULT_TUNABLES)).toBe(
			"Punched in. +100 XP and 1 Australium bar"
		);
		expect(dutyDayPay(14, DEFAULT_TUNABLES)).toBe(
			"+1,100 XP · 1 Australium bar · a Squad Banner"
		);
		expect(dutyDayPay(10, DEFAULT_TUNABLES)).toBe(
			"+100 XP · 1 Australium bar · A Late Slip"
		);
		expect(dutyHowLine(DEFAULT_TUNABLES)).toContain(
			"Every day pays +100 XP and 1 Australium bar, and a star day pays its reward on top."
		);
	});

	test("Admin's values move the lines with the payout", () => {
		const values = effectiveTunables({
			tunables: {
				dailyDuty: { punchBars: 2, punchXp: 250 },
				streakRewards: { barsDay: 4 },
			},
		});
		expect(dutyNextLine(card(3, false), values)).toBe(
			"Today's punch: 5 Australium bars"
		);
		expect(dutyDayPay(4, values)).toBe("+250 XP · 5 Australium bars");
		expect(dutyDayPay(3, values)).toBe("+250 XP · 2 Australium bars");
	});

	test("the API's tunables answer is read over the defaults", () => {
		const values = parseTunablesAnswer({
			season: null,
			tunables: { dailyDuty: { ...DEFAULT_TUNABLES.dailyDuty, punchBars: 2 } },
		});
		expect(dutyDayBarsWith(3, values).total).toBe(5);
		expect(parseTunablesAnswer(null)).toBe(DEFAULT_TUNABLES);
		expect(parseTunablesAnswer({ error: "down" })).toBe(DEFAULT_TUNABLES);
	});
});
