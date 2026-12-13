import { describe, expect, test } from "bun:test";

import type { TimerFeedEntry } from "@renown/game-data";

import { onePerRun } from "./records-view-helpers";

function entry(
	runId: string,
	category: TimerFeedEntry["category"],
	kind: TimerFeedEntry["kind"] = "record"
): TimerFeedEntry {
	return {
		category,
		finishedAt: "2026-12-13T15:41:51.000Z",
		gainMs: null,
		kind,
		missionId: "pl_upward_int_big_apple_barricade",
		runId,
		squad: [],
		timeMs: 2_176_085,
		title: "Big Apple Barricade",
		track: "mission",
	};
}

describe("the short records feed", () => {
	test("shows a run that set several category records once", () => {
		const rows = onePerRun(
			[entry("a", "any"), entry("a", "stock"), entry("a", "duo")],
			5
		);
		expect(rows.map((row) => row.category)).toEqual(["any"]);
	});

	test("keeps other runs and other kinds, up to the limit", () => {
		const rows = onePerRun(
			[
				entry("a", "any"),
				entry("a", "stock"),
				entry("a", "any", "first-clear"),
				entry("b", "any"),
				entry("c", "any"),
			],
			3
		);
		expect(rows.map((row) => `${row.runId}:${row.kind}`)).toEqual([
			"a:record",
			"a:first-clear",
			"b:record",
		]);
	});
});
