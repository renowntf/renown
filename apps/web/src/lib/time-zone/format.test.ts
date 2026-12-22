import { describe, expect, test } from "bun:test";

import {
	fromZoneInput,
	toZoneInput,
	zoneClock,
	zoneDay,
	zoneWords,
} from "./format";

const LATE = "2026-12-21T23:30:00.000Z";

describe("times in the reader's zone", () => {
	test("one stored time is a different day in two zones", () => {
		expect(zoneDay(LATE, "America/New_York")).toBe("21 Dec 2026");
		expect(zoneDay(LATE, "Asia/Tokyo")).toBe("22 Dec 2026");
	});

	test("a clock leaves the day out only on the reader's own today", () => {
		const now = Date.parse("2026-12-22T01:00:00.000Z");
		expect(zoneClock(LATE, now, "Asia/Tokyo")).not.toContain("22");
		expect(zoneClock(LATE, now, "UTC")).toContain("21");
	});

	test("no time gives no words", () => {
		expect(zoneWords("soon", { hour: "numeric" }, "UTC")).toBe("");
		expect(zoneClock("soon", 0, "UTC")).toBe("");
	});
});

describe("date fields", () => {
	test("a field shows the zone's clock and stores UTC", () => {
		expect(toZoneInput(LATE, "Asia/Tokyo")).toBe("2026-12-22T08:30");
		expect(fromZoneInput("2026-12-22T08:30", "Asia/Tokyo")).toBe(LATE);
		expect(toZoneInput("2026-12-22T00:00:00.000Z", "UTC")).toBe(
			"2026-12-22T00:00"
		);
	});

	test("it holds on both sides of a change of clocks", () => {
		// New York: 8 Mar 2026 07:00 UTC forward, 1 Nov 2026 06:00 UTC back.
		for (const at of [
			"2026-03-08T06:30:00.000Z",
			"2026-03-08T07:30:00.000Z",
			"2026-11-01T04:30:00.000Z",
			"2026-11-01T07:30:00.000Z",
		]) {
			expect(
				fromZoneInput(toZoneInput(at, "America/New_York"), "America/New_York")
			).toBe(at);
		}
	});

	test("an empty field is no time", () => {
		expect(fromZoneInput("", "UTC")).toBeNull();
		expect(toZoneInput("", "UTC")).toBe("");
	});
});
