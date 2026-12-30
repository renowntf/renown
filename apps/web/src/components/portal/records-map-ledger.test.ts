import { describe, expect, test } from "bun:test";
import type { TimerMissionSummary } from "@renown/game-data";

import type { ProfileMission } from "./records-map-data";
import { ledgerOf } from "./records-map-ledger";

// A map profile's ledger, zero rows and one row (owner, 8 Dec 2026): a time
// column that no mission fills is left out, so no heading stands over
// nothing. Example data only.

const MISSIONS: ProfileMission[] = [
	{
		difficulty: "advanced",
		id: "one",
		name: "Mission One",
		popfile: "mvm_example_one",
		waves: 6,
	},
	{
		difficulty: "expert",
		id: "two",
		name: "Mission Two",
		popfile: "mvm_example_two",
		waves: 5,
	},
];

function board(
	popfile: string,
	fill: Partial<TimerMissionSummary> = {}
): TimerMissionSummary {
	return {
		finishers: 0,
		mapId: "mvm_example",
		missionId: popfile,
		record: null,
		seasonRecord: null,
		title: popfile,
		track: "mission",
		waves: 6,
		you: null,
		...fill,
	};
}

const RECORD: NonNullable<TimerMissionSummary["record"]> = {
	finishedAt: "2026-12-08T00:00:00.000Z",
	gapMs: 0,
	place: 1,
	points: 100,
	runId: "srv:r1",
	splitsMs: [1000],
	squad: [],
	timeMs: 1000,
};

function ledger(boards: readonly TimerMissionSummary[]) {
	return ledgerOf(MISSIONS, (popfile) =>
		boards.filter((entry) => entry.missionId === popfile)
	);
}

describe("a map's ledger of missions", () => {
	test("lists every mission, with or without a board", () => {
		expect(ledger([]).lines.map((line) => line.mission.id)).toEqual([
			"one",
			"two",
		]);
	});

	test("with no time on the map it has no time column and no chip", () => {
		expect(ledger([]).times).toBe("none");
		const untimed = ledger([
			board("mvm_example_one"),
			board("mvm_example_one", { track: "blitz" }),
			board("mvm_example_two"),
		]);
		expect(untimed.times).toBe("none");
		expect(untimed.namesBoards).toBe(false);
		expect(untimed.lines.map((line) => line.boards.length)).toEqual([0, 0]);
	});

	test("one record brings the World record column, not Your best", () => {
		const one = ledger([
			board("mvm_example_one", { finishers: 1, record: RECORD }),
			board("mvm_example_two"),
		]);
		expect(one.times).toBe("record");
		expect(one.lines[0]?.best?.record).toBe(RECORD);
		expect(one.lines[1]?.best).toBeUndefined();
	});

	test("a best time of the merc's own brings Your best too", () => {
		const mine = ledger([
			board("mvm_example_one", {
				finishers: 1,
				record: RECORD,
				you: { place: 1, timeMs: 1000 },
			}),
		]);
		expect(mine.times).toBe("all");
	});

	test("the Boards column is named for a mission with several timed boards", () => {
		const timed = { finishers: 1, record: RECORD };
		expect(ledger([board("mvm_example_one", timed)]).namesBoards).toBe(false);
		expect(
			ledger([
				board("mvm_example_one", timed),
				board("mvm_example_one", { track: "blitz" }),
			]).namesBoards
		).toBe(false);
		expect(
			ledger([
				board("mvm_example_one", timed),
				board("mvm_example_one", { ...timed, track: "blitz" }),
			]).namesBoards
		).toBe(true);
	});

	test("a record on another track alone is named, so it never passes for the mission's", () => {
		const timed = { finishers: 1, record: RECORD };
		const blitz = ledger([
			board("mvm_example_one", { ...timed, track: "blitz" }),
			board("mvm_example_two", timed),
		]);
		expect(blitz.namesBoards).toBe(true);
		expect(blitz.lines.map((line) => line.named)).toEqual([true, false]);
	});

	test("the full mission's board is read before any other track", () => {
		const timed = { finishers: 1, record: RECORD };
		const other = board("mvm_example_one", { ...timed, track: "blitz" });
		const full = board("mvm_example_one", timed);
		expect(ledger([other, full]).lines[0]?.best).toBe(full);
	});
});
