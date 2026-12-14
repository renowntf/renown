import { describe, expect, test } from "bun:test";

import {
	DEFAULT_OPERATION_CONFIG,
	getPlaylistStates,
	isQueueEntryId,
	QUEUE_MAX_ENTRIES,
	type QueueSelection,
	resolveSelection,
} from "@renown/game-data";

import {
	pickableIds,
	pickGroups,
	picksLeftOut,
	queueMark,
	stampClick,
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

// The stamps agree with "Queues N missions" over them (owner, 13 Dec 2026:
// with "Only uncompleted" on, the bar said 22 missions and the stamps showed
// none). Example ids only.
describe("Queue marks on the stamps", () => {
	const board = [
		"missions:mvm_example_a.pop",
		"missions:mvm_example_b.pop",
		"missions:mvm_example_c.pop",
	];
	// Two mercs: both cleared a, one cleared b.
	const cleared = [
		["missions:mvm_example_a.pop", "missions:mvm_example_b.pop"],
		["missions:mvm_example_a.pop"],
	];
	const marks = (selection: QueueSelection) => {
		const picked = selection.entryIds.filter((id) => board.includes(id));
		const resolved = resolveSelection(selection, board, cleared);
		return board.map((id) => queueMark(id, selection, resolved, picked));
	};

	test("only uncompleted and nothing ticked marks every mission it draws", () => {
		expect(marks({ entryIds: [], pick: "uncompleted" })).toEqual([
			null,
			"auto",
			"auto",
		]);
	});

	test("nothing ticked and the switch off is any mission: no marks", () => {
		expect(marks({ entryIds: [], pick: "chosen" })).toEqual([null, null, null]);
	});

	test("a ticked mission everyone cleared reads skipped, not queued", () => {
		expect(
			marks({
				entryIds: ["missions:mvm_example_a.pop", "missions:mvm_example_c.pop"],
				pick: "uncompleted",
			})
		).toEqual(["skipped", null, "ticked"]);
		expect(
			marks({
				entryIds: ["missions:mvm_example_a.pop", "missions:mvm_example_c.pop"],
				pick: "chosen",
			})
		).toEqual(["ticked", null, "ticked"]);
	});

	test("when every tick is cleared the queue takes them all, so none is skipped", () => {
		expect(
			marks({ entryIds: ["missions:mvm_example_a.pop"], pick: "uncompleted" })
		).toEqual(["ticked", null, null]);
	});
});

describe("a stamp click", () => {
	const A = "missions:mvm_example_a.pop";
	const B = "missions:mvm_example_b.pop";
	const open = { available: [A, B], ids: [A], locked: false };

	test("flips a usable tick and never only chooses", () => {
		expect(stampClick(B, open)).toEqual({ kind: "tick", on: true });
		expect(stampClick(A, open)).toEqual({ kind: "tick", on: false });
	});

	test("locked, too small for the party or without a queue, it shows the mission", () => {
		expect(stampClick(B, { ...open, locked: true })).toEqual({ kind: "view" });
		expect(stampClick(B, { ...open, available: [A] })).toEqual({
			kind: "view",
		});
		expect(stampClick(B, null)).toEqual({ kind: "view" });
	});

	test("at the most one queue can name, a tick adds nothing", () => {
		const full = Array.from({ length: QUEUE_MAX_ENTRIES }, (_, i) => `x${i}`);
		const available = [...full, B];
		expect(stampClick(B, { available, ids: full, locked: false })).toEqual({
			kind: "tick",
			on: true,
		});
		const next = togglePicks(full, available, [B], true);
		expect(next).toEqual(full);
		expect(picksLeftOut(next, available, [B])).toBe(1);
	});
});
