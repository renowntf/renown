import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
	CONTRACT_ROTATION_WEEKLY_RESET_DAY,
	contractWeekPeriod,
	rotationResets,
	rotationWeekStart,
} from "../src/contract-rotation";
import { DAY_MS, HOUR_MS, WEEK_MS } from "../src/lib/calendar";
import {
	contractWeekNumber,
	TUESDAY_DAY_INDEX,
	WEEK_START_UTC_DAY,
	weekStartMs,
} from "../src/lib/rotation-calendar";
import { defined, pluginSource } from "./plugin-source";

// Weekly contracts reset on Tuesday 00:00 UTC, the week every other part
// counts (lib/rotation-calendar.ts). They used to reset on Thursday 00:00
// UTC: the plugin and the API numbered weeks as whole weeks since 1 January
// 1970, "week-" plus floor(seconds / 604800).

/** Plugin code that counts weeks from Thursday, 1 January 1970. */
const THURSDAY_WEEKS = /604800|\(day \+ 4\) % 7/;

/** The period key weekly contracts had before, for a time in ms. */
function thursdayKey(at: number): string {
	return `week-${Math.floor(at / WEEK_MS)}`;
}

// Example Tuesdays: 8 Dec 2026, 5 Jan 2027 and 29 Feb 2028.
const TUESDAYS = [
	Date.parse("2026-12-08T00:00:00.000Z"),
	Date.parse("2027-01-05T00:00:00.000Z"),
	Date.parse("2028-02-29T00:00:00.000Z"),
];

// Every hour from 1 Jan 2022 to 1 Jan 2029.
const FROM = Date.parse("2022-01-01T00:00:00.000Z");
const TO = Date.parse("2029-01-01T00:00:00.000Z");
function* hours(): Generator<number> {
	for (let at = FROM; at < TO; at += HOUR_MS) {
		yield at;
	}
}

describe("the contract week", () => {
	test("starts on Tuesday 00:00 UTC", () => {
		expect(WEEK_START_UTC_DAY).toBe(2);
		expect(CONTRACT_ROTATION_WEEKLY_RESET_DAY).toBe(2);
		for (const tuesday of TUESDAYS) {
			expect(new Date(tuesday).getUTCDay()).toBe(2);
			expect(weekStartMs(new Date(tuesday))).toBe(tuesday);
			expect(weekStartMs(new Date(tuesday - 1))).toBe(tuesday - WEEK_MS);
			expect(rotationWeekStart(tuesday + WEEK_MS - 1)).toBe(tuesday);
		}
	});

	test("the weekly period turns over exactly at Tuesday 00:00 UTC", () => {
		for (const tuesday of TUESDAYS) {
			const week = contractWeekPeriod(tuesday);
			expect(contractWeekPeriod(tuesday - 1)).not.toBe(week);
			expect(contractWeekPeriod(tuesday + WEEK_MS - 1)).toBe(week);
			expect(contractWeekPeriod(tuesday + WEEK_MS)).not.toBe(week);
		}
		for (const at of hours()) {
			const turned = contractWeekPeriod(at) !== contractWeekPeriod(at - 1);
			const tuesdayMidnight =
				new Date(at).getUTCDay() === 2 && at % DAY_MS === 0;
			expect(turned).toBe(tuesdayMidnight);
		}
	});

	test("the site's weekly countdown runs to the next Tuesday 00:00 UTC", () => {
		for (const tuesday of TUESDAYS) {
			const next = new Date(tuesday + WEEK_MS).toISOString();
			expect(rotationResets(tuesday).weekly).toBe(next);
			expect(rotationResets(tuesday + WEEK_MS - 1).weekly).toBe(next);
		}
	});

	test("no new week key is the Thursday key of an earlier week", () => {
		// A payout kept under an old key can only stand for the Tuesday week
		// the new key names: the old week with that number started on the
		// Thursday inside it. So no week is refused pay for an older one.
		for (const at of hours()) {
			const start = weekStartMs(new Date(at));
			const number = contractWeekNumber(new Date(at));
			const oldWeekStarts = number * WEEK_MS;
			expect(oldWeekStarts).toBeGreaterThanOrEqual(start);
			expect(oldWeekStarts).toBeLessThan(start + WEEK_MS);
			expect(new Date(oldWeekStarts).getUTCDay()).toBe(4);
		}
	});

	test("Thursday to Monday keep the Thursday key, so nothing pays twice", () => {
		// The plugin keeps a merc's weekly progress and the API its payouts
		// by these keys. From Thursday to Monday the new key is the old one,
		// so a switch on those days restarts no progress and pays nothing
		// again; on Tuesday and Wednesday it is the coming Thursday's.
		for (const at of hours()) {
			const weekday = new Date(at).getUTCDay();
			const next = `week-${Math.floor(at / WEEK_MS) + 1}`;
			const expected = weekday === 2 || weekday === 3 ? next : thursdayKey(at);
			expect(contractWeekPeriod(at)).toBe(expected);
		}
	});
});

describe("the plugin's contract week", () => {
	const source = pluginSource("contracts_progress.inc");

	test("starts on the same day as game-data's", () => {
		expect(Number(defined(source, "RENOWN_WEEK_START_DAY"))).toBe(
			TUESDAY_DAY_INDEX
		);
	});

	test("numbers weeks as contractWeekNumber does", () => {
		expect(source).toContain(
			"return (now / 86400 - RENOWN_WEEK_START_DAY) / 7 + 1;"
		);
		// That line, in SourcePawn's whole-number division, for Unix seconds.
		const plugin = (now: number) =>
			Math.trunc((Math.trunc(now / 86_400) - TUESDAY_DAY_INDEX) / 7) + 1;
		for (const at of hours()) {
			const seconds = Math.floor(at / 1000);
			expect(plugin(seconds)).toBe(contractWeekNumber(new Date(at)));
		}
	});

	test("no plugin file counts weeks from Thursday any more", () => {
		const folder = join(
			import.meta.dir,
			"../../../game/tf/addons/sourcemod/scripting/renown"
		);
		const thursdayWeeks = readdirSync(folder)
			.filter((file) => file.endsWith(".inc"))
			.filter((file) =>
				THURSDAY_WEEKS.test(readFileSync(join(folder, file), "utf8"))
			);
		expect(thursdayWeeks).toEqual([]);
	});
});
