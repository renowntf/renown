import { describe, expect, test } from "bun:test";

import { getPlaylistState, getPlaylistStates } from "@renown/game-data";

import { boardRows, filterRows, modeCounts } from "./board-view";
import { entryObjective } from "./objective-rules";
import { COUNTDOWN_PREFIX, entryFacts } from "./playlist-data";

// Example data only: a fixed day of the schedule.
const NOW = new Date("2026-12-01T10:30:00.000Z");

describe("Raid and Escort on the Play screen", () => {
	const raid = getPlaylistState("raid", NOW).current.entries[0];
	const escort = getPlaylistState("escort", NOW).current.entries[0];

	test("the board has both, with their own mode filters and counts", () => {
		const rows = boardRows(getPlaylistStates(NOW), [], new Set());
		const counts = modeCounts(rows);
		expect(counts.get("raid")).toBe(2);
		expect(counts.get("escort")).toBe(2);
		const onlyRaid = filterRows(rows, {
			live: false,
			mode: "raid",
			todo: false,
		});
		expect(onlyRaid.map((row) => row.entry.objective)).toEqual([
			"raid",
			"raid",
		]);
		// Like Expeditions, nothing to clear: the run is won or lost on the clock.
		expect(onlyRaid.every((row) => !row.clearable)).toBe(true);
		expect(COUNTDOWN_PREFIX.raid).toBe("New maps in");
		expect(COUNTDOWN_PREFIX.escort).toBe("New maps in");
	});

	test("a Raid shows its 5 points", () => {
		expect(raid).toBeDefined();
		if (!raid) {
			return;
		}
		expect(entryFacts(raid)[0]).toBe("5 points");
	});

	test("an Escort shows its 3 legs", () => {
		expect(escort).toBeDefined();
		if (!escort) {
			return;
		}
		expect(entryFacts(escort)[0]).toBe("3 legs");
	});

	test("Civilian shows its Engineers and Defend the Fort its clock", () => {
		const facts = (["civilian", "fort"] as const).map((id) =>
			getPlaylistState(id, NOW).current.entries.map(
				(entry) => entryFacts(entry)[0]
			)
		);
		expect(facts).toEqual([
			["3 Engineers", "3 Engineers"],
			["Hold 8 min", "Hold 8 min"],
		]);
		const counts = modeCounts(boardRows(getPlaylistStates(NOW), [], new Set()));
		expect(counts.get("civilian")).toBe(2);
		expect(counts.get("fort")).toBe(2);
	});

	test("an Expedition, or an older API with no objective, is unchanged", () => {
		const expedition = getPlaylistState("expeditions", NOW).current.entries[0];
		expect(expedition).toBeDefined();
		if (!expedition) {
			return;
		}
		expect(entryFacts(expedition)[0]).toBe("Endless");
		// On an MvM map it names Renown's own mission; a route has its own.
		const onMvm = { ...expedition, aotRouteId: null };
		expect(entryFacts(onMvm)[1]).toBe("Full Roster");
		const onRoute = { ...expedition, aotRouteId: "route" };
		expect(entryFacts(onRoute)).not.toContain("Full Roster");
		const older = {
			...expedition,
			objective: undefined,
		} as unknown as typeof expedition;
		expect(entryObjective(older)).toBe("none");
	});
});

describe("Gauntlet on the Play screen", () => {
	const gauntlet = getPlaylistState("gauntlet", NOW).current.entries[0];

	test("shows its Spare Parts", () => {
		expect(gauntlet).toBeDefined();
		if (!gauntlet) {
			return;
		}
		expect(entryObjective(gauntlet)).toBe("gauntlet");
		expect(entryFacts(gauntlet)[0]).toBe("3 Spare Parts");
		expect(COUNTDOWN_PREFIX.gauntlet).toBe("New maps in");
		const rows = boardRows(getPlaylistStates(NOW), [], new Set());
		expect(modeCounts(rows).get("gauntlet")).toBe(3);
	});
});
