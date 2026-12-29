import { describe, expect, test } from "bun:test";

import { parseRotation, parseTrackAnswer, withTracked } from "../contract-rotation";
import { readTrackedOnly, trackedUrl } from "./tracked-place";

describe("The Tracked filter in the address", () => {
	test("goes on and off, and leaves the rest alone", () => {
		const on = trackedUrl("https://renown.tf/contracts?a=b#drawer", true);
		expect(on).toBe("/contracts?a=b&tracked=1#drawer");
		expect(readTrackedOnly("?a=b&tracked=1")).toBe(true);
		expect(trackedUrl(`https://renown.tf${on}`, false)).toBe(
			"/contracts?a=b#drawer"
		);
		expect(readTrackedOnly("?tracked=0")).toBe(false);
		expect(readTrackedOnly("")).toBe(false);
	});
});

describe("Tracked contracts from the API", () => {
	const contract = (id: string, tracked?: boolean) => ({
		description: "Destroy robots",
		goal: 10,
		id,
		progress: 2,
		reward: { bars: 1, xp: 100 },
		statKey: "robots",
		title: id,
		...(tracked ? { tracked } : {}),
	});
	const answer = {
		daily: {
			contracts: [contract("one", true), contract("two")],
			rerollsLeft: 1,
			resetsAt: "2026-12-02T00:00:00.000Z",
		},
		weekly: {
			bonus: { completed: false, reward: { bars: 5, xp: 500 } },
			contracts: [contract("week")],
			resetsAt: "2026-12-08T00:00:00.000Z",
		},
	};

	test("the board carries them, and a new list replaces the marks", () => {
		const rotation = parseRotation(
			answer,
			Date.parse("2026-12-01T12:00:00.000Z")
		);
		if (!rotation) {
			throw new Error("The board did not parse");
		}
		const marks = (board: typeof rotation) =>
			[...board.daily.contracts, ...board.weekly.contracts]
				.filter((entry) => entry.tracked)
				.map((entry) => entry.id);
		expect(marks(rotation)).toEqual(["one"]);
		const ids = parseTrackAnswer({ tracked: ["two", "week", 7] });
		expect(ids).toEqual(["two", "week"]);
		expect(marks(withTracked(rotation, ids ?? []))).toEqual(["two", "week"]);
		expect(parseTrackAnswer({})).toBeNull();
	});
});
