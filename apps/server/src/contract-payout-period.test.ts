import { describe, expect, test } from "bun:test";
import { contractWeekPeriod } from "@renown/game-data";

import { contractPeriod } from "./contract-payout-store";

// The period a weekly contract's payout and metal are keyed by: the week
// from Tuesday 00:00 UTC, the one the plugin resets weekly progress on.

const MONDAY_LATE = new Date("2026-12-07T23:59:59.999Z");
const TUESDAY = new Date("2026-12-08T00:00:00.000Z");
const THURSDAY = new Date("2026-12-10T00:00:00.000Z");
const NEXT_MONDAY_LATE = new Date("2026-12-14T23:59:59.999Z");

describe("weekly contract payout periods", () => {
	test("turn over on Tuesday 00:00 UTC, not on Thursday", () => {
		const week = contractPeriod("weekly", TUESDAY);
		expect(contractPeriod("weekly", MONDAY_LATE)).not.toBe(week);
		expect(contractPeriod("weekly", THURSDAY)).toBe(week);
		expect(contractPeriod("weekly", NEXT_MONDAY_LATE)).toBe(week);
	});

	test("are game-data's contract week", () => {
		for (const at of [MONDAY_LATE, TUESDAY, THURSDAY, NEXT_MONDAY_LATE]) {
			expect(contractPeriod("weekly", at)).toBe(
				contractWeekPeriod(at.getTime())
			);
		}
	});

	test("keep the key the week had from Thursday to Monday", () => {
		// Before, a week ran from Thursday: week-2971 began on 10 Dec 2026.
		expect(contractPeriod("weekly", THURSDAY)).toBe("week-2971");
		expect(contractPeriod("weekly", NEXT_MONDAY_LATE)).toBe("week-2971");
		expect(contractPeriod("weekly", MONDAY_LATE)).toBe("week-2970");
	});

	test("leave daily and season periods as they were", () => {
		expect(contractPeriod("daily", TUESDAY)).toBe("day-20795");
		expect(contractPeriod("season", TUESDAY, 3)).toBe(
			contractPeriod("season", THURSDAY, 3)
		);
	});
});
