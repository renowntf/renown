import { describe, expect, test } from "bun:test";

import { getPlaylistState, getPlaylistStates } from "@renown/game-data";

import { boardRows, filterRows, modeCounts } from "./board-view";
import { entryObjective, objectiveRoute } from "./objective-rules";
import { COUNTDOWN_PREFIX, entryFacts, routeRule } from "./playlist-data";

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

	test("a Raid shows its 5 points and the clock", () => {
		expect(raid).toBeDefined();
		if (!raid) {
			return;
		}
		expect(routeRule("raid", raid)).toEqual({
			label: "Objective",
			text: "Capture 5 control points in order, 10 min on the clock",
		});
		expect(objectiveRoute("raid", raid)).toMatchObject({
			ends: ["5 points", "10 min"],
			steps: ["A", "B", "C", "D", "E"],
		});
		expect(entryFacts(raid)[0]).toBe("5 points");
	});

	test("an Escort shows its 3 legs and the clock", () => {
		expect(escort).toBeDefined();
		if (!escort) {
			return;
		}
		expect(routeRule("escort", escort).text).toBe(
			"Walk the Civilian through 3 drop points, 10 min on the clock"
		);
		expect(objectiveRoute("escort", escort)?.steps).toEqual(["1", "2", "3"]);
		expect(entryFacts(escort)[0]).toBe("3 legs");
	});

	test("an Expedition, or an older API with no objective, is unchanged", () => {
		const expedition = getPlaylistState("expeditions", NOW).current.entries[0];
		expect(expedition).toBeDefined();
		if (!expedition) {
			return;
		}
		expect(objectiveRoute("expeditions", expedition)).toBeNull();
		expect(routeRule("expeditions", expedition).label).toBe("Stars");
		expect(entryFacts(expedition)[0]).toBe("Endless");
		const older = {
			...expedition,
			objective: undefined,
		} as unknown as typeof expedition;
		expect(entryObjective(older)).toBe("none");
	});
});

describe("Gauntlet on the Play screen", () => {
	const gauntlet = getPlaylistState("gauntlet", NOW).current.entries[0];

	test("shows its Spare Parts and depth stars, no objective tiles", () => {
		expect(gauntlet).toBeDefined();
		if (!gauntlet) {
			return;
		}
		expect(entryObjective(gauntlet)).toBe("gauntlet");
		expect(objectiveRoute("gauntlet", gauntlet)).toBeNull();
		expect(routeRule("gauntlet", gauntlet)).toEqual({
			label: "Stars",
			text: "One star for every 5 waves cleared, until the Spare Parts run out",
		});
		expect(entryFacts(gauntlet)[0]).toBe("3 Spare Parts");
		expect(COUNTDOWN_PREFIX.gauntlet).toBe("New maps in");
		const rows = boardRows(getPlaylistStates(NOW), [], new Set());
		expect(modeCounts(rows).get("gauntlet")).toBe(3);
	});
});
