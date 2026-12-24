import { describe, expect, test } from "bun:test";

import {
	parseTimerInvalid,
	TIMER_INVALID_LABELS,
	timerInvalidWords,
} from "../src/timer-invalid";

describe("runs that do not count", () => {
	test("the reason ids titan.tf and the plugin share", () => {
		expect(Object.keys(TIMER_INVALID_LABELS).sort()).toEqual([
			"cash",
			"cheats",
			"command",
			"god",
			"noclip",
			"respawn",
			"skipped",
			"spawned",
			"speed",
			"staff",
			"teleport",
		]);
	});

	test("says what happened and when", () => {
		expect(timerInvalidWords({ reason: "cash", wave: 3 })).toBe(
			"Cash set by command, wave 3"
		);
		expect(timerInvalidWords({ reason: "god", wave: 0 })).toBe(
			"God mode, before the first wave"
		);
		expect(timerInvalidWords({ reason: "staff", wave: 0 })).toBe(
			"Marked by staff"
		);
	});

	test("reads only a known reason, and a wave it cannot read as 0", () => {
		expect(parseTimerInvalid({ reason: "cash", wave: 3 })).toEqual({
			reason: "cash",
			wave: 3,
		});
		expect(parseTimerInvalid({ reason: "cash", wave: "3" })?.wave).toBe(0);
		expect(parseTimerInvalid({ reason: "cash", wave: -2 })?.wave).toBe(0);
		expect(parseTimerInvalid({ reason: "toString", wave: 1 })).toBeNull();
		expect(parseTimerInvalid(null)).toBeNull();
		expect(parseTimerInvalid(undefined)).toBeNull();
	});
});
