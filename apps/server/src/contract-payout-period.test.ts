import { describe, expect, test } from "bun:test";
import { contractWeekPeriod } from "@renown/game-data";

import {
	contractMetalCredits,
	dueContractPayouts,
	reportedContractPeriod,
} from "./contract-payout-period";

// The period a contract's payout and metal are keyed by. A game server names
// the period of the progress it reports: the UTC day, or the week from
// Tuesday 00:00 UTC, the one the plugin resets weekly progress on. A plugin
// built before weeks turned on Tuesday names none and counts Thursday weeks.

const MONDAY_LATE = new Date("2026-12-07T23:59:59.999Z");
const TUESDAY = new Date("2026-12-08T00:00:00.000Z");
const WEDNESDAY = new Date("2026-12-09T12:00:00.000Z");
const THURSDAY = new Date("2026-12-10T00:00:00.000Z");
const NEXT_MONDAY_LATE = new Date("2026-12-14T23:59:59.999Z");

/** The week number a current plugin reports at a time (GetRenownWeekNumber). */
function pluginWeek(at: Date): number {
	return Math.floor((Math.floor(at.getTime() / 86_400_000) - 5) / 7) + 1;
}

/** The day number a plugin reports at a time. */
function pluginDay(at: Date): number {
	return Math.floor(at.getTime() / 86_400_000);
}

describe("weekly contract payout periods", () => {
	test("turn over on Tuesday 00:00 UTC, not on Thursday", () => {
		const week = reportedContractPeriod("weekly", pluginWeek(TUESDAY), TUESDAY);
		expect(week).not.toBeNull();
		expect(
			reportedContractPeriod("weekly", pluginWeek(MONDAY_LATE), MONDAY_LATE)
		).not.toBe(week);
		for (const at of [THURSDAY, NEXT_MONDAY_LATE]) {
			expect(reportedContractPeriod("weekly", pluginWeek(at), at)).toBe(week);
		}
	});

	test("are game-data's contract week for a current plugin", () => {
		for (const at of [MONDAY_LATE, TUESDAY, THURSDAY, NEXT_MONDAY_LATE]) {
			expect(reportedContractPeriod("weekly", pluginWeek(at), at)).toBe(
				contractWeekPeriod(at.getTime())
			);
		}
	});

	test("keep the key the week had from Thursday to Monday", () => {
		// Before, a week ran from Thursday: week-2971 began on 10 Dec 2026.
		expect(reportedContractPeriod("weekly", 2971, THURSDAY)).toBe("week-2971");
		expect(reportedContractPeriod("weekly", 2971, NEXT_MONDAY_LATE)).toBe(
			"week-2971"
		);
		expect(reportedContractPeriod("weekly", 2970, MONDAY_LATE)).toBe(
			"week-2970"
		);
	});

	test("stay the Thursday week for a sync that names no period", () => {
		// An older plugin still holds last week's finished contracts on
		// Tuesday and Wednesday. Keyed by its own week, they are not paid
		// again when the API's week has turned.
		expect(reportedContractPeriod("weekly", undefined, MONDAY_LATE)).toBe(
			"week-2970"
		);
		expect(reportedContractPeriod("weekly", undefined, TUESDAY)).toBe(
			"week-2970"
		);
		expect(reportedContractPeriod("weekly", undefined, WEDNESDAY)).toBe(
			"week-2970"
		);
		expect(reportedContractPeriod("weekly", undefined, THURSDAY)).toBe(
			"week-2971"
		);
		expect(reportedContractPeriod("weekly", undefined, NEXT_MONDAY_LATE)).toBe(
			"week-2971"
		);
	});

	test("pay a period just turned by its own key, never by the new one", () => {
		// The game server's week has not turned yet, the API's has.
		expect(reportedContractPeriod("weekly", 2970, TUESDAY)).toBe("week-2970");
	});

	test("do not pay a period the API does not know", () => {
		expect(reportedContractPeriod("weekly", 2969, TUESDAY)).toBeNull();
		expect(reportedContractPeriod("weekly", 2972, TUESDAY)).toBeNull();
		expect(reportedContractPeriod("weekly", 0, TUESDAY)).toBeNull();
	});
});

describe("daily and season contract payout periods", () => {
	test("are the UTC day, named or not", () => {
		expect(reportedContractPeriod("daily", undefined, TUESDAY)).toBe(
			"day-20795"
		);
		expect(reportedContractPeriod("daily", pluginDay(TUESDAY), TUESDAY)).toBe(
			"day-20795"
		);
	});

	test("pay yesterday's day by its own key and no other day", () => {
		expect(reportedContractPeriod("daily", 20_794, TUESDAY)).toBe("day-20794");
		expect(reportedContractPeriod("daily", 20_793, TUESDAY)).toBeNull();
		expect(reportedContractPeriod("daily", 20_796, TUESDAY)).toBeNull();
	});

	test("are the API's season, whatever the sync names", () => {
		expect(reportedContractPeriod("season", undefined, TUESDAY, 3)).toBe(
			"season-3"
		);
		expect(reportedContractPeriod("season", 7, THURSDAY, 3)).toBe("season-3");
	});
});

describe("a sync's contract payouts and metal", () => {
	const payable = new Map([
		["weekly-tanks", { cadence: "weekly", title: "Tank week", xp: 5000 }],
		["daily-giants", { cadence: "daily", title: "Giants", xp: 300 }],
	]);
	const rates = new Map([
		["weekly-tanks", { cadence: "weekly", scrap: 9, title: "Tank week" }],
		["daily-giants", { cadence: "daily", scrap: 1, title: "Giants" }],
	]);
	const steamId = "76561198000000001";

	test("an older plugin's finished week is not due again on Tuesday", () => {
		const reported = [{ completed: true, id: "weekly-tanks" }];
		const monday = dueContractPayouts(steamId, reported, payable, MONDAY_LATE);
		const wednesday = dueContractPayouts(steamId, reported, payable, WEDNESDAY);
		expect(monday.map((entry) => entry.key)).toEqual([
			`${steamId}:weekly-tanks:week-2970`,
		]);
		expect(wednesday.map((entry) => entry.key)).toEqual(
			monday.map((entry) => entry.key)
		);
		const metal = (at: Date) =>
			contractMetalCredits(reported, rates, 0, at).map((entry) => entry.key);
		expect(metal(WEDNESDAY)).toEqual(metal(MONDAY_LATE));
		expect(metal(WEDNESDAY)).toEqual(["contract:weekly-tanks:week-2970"]);
	});

	test("a current plugin is due by the period it names", () => {
		const reported = [
			{ completed: true, id: "weekly-tanks", period: 2971 },
			{ completed: true, id: "daily-giants", period: pluginDay(WEDNESDAY) },
			{ completed: false, id: "daily-giants", period: pluginDay(WEDNESDAY) },
		];
		expect(
			dueContractPayouts(steamId, reported, payable, WEDNESDAY).map(
				(entry) => entry.key
			)
		).toEqual([
			`${steamId}:weekly-tanks:week-2971`,
			`${steamId}:daily-giants:day-20796`,
		]);
		expect(
			contractMetalCredits(reported, rates, 0, WEDNESDAY).map(
				(entry) => entry.key
			)
		).toEqual([
			"contract:weekly-tanks:week-2971",
			"contract:daily-giants:day-20796",
		]);
	});

	test("a period the API does not know is due nothing", () => {
		const reported = [{ completed: true, id: "weekly-tanks", period: 2960 }];
		expect(dueContractPayouts(steamId, reported, payable, WEDNESDAY)).toEqual(
			[]
		);
		expect(contractMetalCredits(reported, rates, 0, WEDNESDAY)).toEqual([]);
	});
});
