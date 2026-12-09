import { describe, expect, test } from "bun:test";

import {
	DEFAULT_OPERATION_CONFIG,
	getPlaylistStates,
	isQueueEntryId,
	QUEUE_MAX_ENTRIES,
} from "@renown/game-data";

import {
	pickableIds,
	pickGroups,
	picksLeftOut,
	togglePicks,
} from "./mission-pick";

// "Queue all" in the mission picker. Example data only: a fixed day of the
// schedule at Admin's largest settings.

const NOW = new Date("2026-12-09T08:00:00.000Z");
const FULLEST = {
	operation: {
		...DEFAULT_OPERATION_CONFIG,
		dailyExpeditionCount: 99,
		weeklyMissionCount: 99,
	},
};

describe("Queue all", () => {
	test("every playlist ticked in a row keeps every pick, each one a queue can name", () => {
		const groups = pickGroups(getPlaylistStates(NOW, FULLEST), 1);
		const available = pickableIds(groups);
		let picked: readonly string[] = [];
		for (const group of groups) {
			const ids = group.entries.map((entry) => entry.id);
			const next = togglePicks(picked, available, ids, true);
			expect(picksLeftOut(next, available, ids)).toBe(0);
			picked = next;
		}
		expect(picked).toEqual(available);
		expect(picked.length).toBeLessThanOrEqual(QUEUE_MAX_ENTRIES);
		expect(picked.filter((id) => !isQueueEntryId(id))).toEqual([]);
	});

	test("a pick past the cap is cut, and the cut is counted for the toast", () => {
		const available = Array.from(
			{ length: QUEUE_MAX_ENTRIES + 4 },
			(_, index) => `missions:mvm_example_${index}.pop`
		);
		const next = togglePicks([], available, available, true);
		expect(next).toHaveLength(QUEUE_MAX_ENTRIES);
		expect(picksLeftOut(next, available, available)).toBe(4);
		// An id that is not on screen any more is not counted as cut.
		expect(picksLeftOut(next, available, ["raid:mvm_gone.pop"])).toBe(0);
	});
});
