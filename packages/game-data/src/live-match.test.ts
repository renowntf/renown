import { describe, expect, test } from "bun:test";

import { liveMatchNow, liveMatchSeconds } from "./live-match";

const startedAt = "2026-12-12T12:00:00.000Z";
const updatedAt = "2026-12-12T12:30:00.000Z";
const at = (iso: string, seconds: number) => Date.parse(iso) + seconds * 1000;

describe("liveMatchNow", () => {
	test("is the API's time, whatever the device's clock says", () => {
		const now = Date.parse(updatedAt);
		expect(liveMatchNow({ skewMs: -300_000 }, now + 300_000)).toBe(now);
		expect(liveMatchNow({}, now)).toBe(now);
	});
});

describe("liveMatchSeconds", () => {
	test("counts play time, not the wait before it", () => {
		expect(
			liveMatchSeconds(
				{ phase: "setup", playedSeconds: 95, startedAt, updatedAt },
				at(updatedAt, 4)
			)
		).toBe(95);
	});

	test("runs on between reports while a wave runs", () => {
		expect(
			liveMatchSeconds(
				{ phase: "wave", playedSeconds: 95, startedAt, updatedAt },
				at(updatedAt, 4)
			)
		).toBe(99);
	});

	test("waits for the next report after 30 s", () => {
		expect(
			liveMatchSeconds(
				{ phase: "wave", playedSeconds: 95, startedAt, updatedAt },
				at(updatedAt, 300)
			)
		).toBe(125);
	});

	test("a page that asks more rarely lets it run on for longer", () => {
		const match = {
			phase: "wave",
			playedSeconds: 95,
			startedAt,
			updatedAt,
		} as const;
		expect(liveMatchSeconds(match, at(updatedAt, 60), 75_000)).toBe(155);
		expect(liveMatchSeconds(match, at(updatedAt, 300), 75_000)).toBe(170);
	});

	test("an older server: the time since the first merc arrived", () => {
		expect(
			liveMatchSeconds(
				{ phase: "wave", startedAt, updatedAt },
				at(startedAt, 61)
			)
		).toBe(61);
	});
});
