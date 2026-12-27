import { describe, expect, test } from "bun:test";

import { getPlaylistState } from "@renown/game-data";

import { missionHeading } from "./playlist-data";

// Example data only: a fixed day of the schedule.
const NOW = new Date("2026-12-16T10:30:00.000Z");

const entries = (id: Parameters<typeof getPlaylistState>[0]) =>
	getPlaylistState(id, NOW).current.entries;

describe("The order sheet's mission name under the photo", () => {
	test("a map with no mission name is named once, on the photo", () => {
		for (const id of [
			"expeditions",
			"raid",
			"escort",
			"civilian",
			"fort",
			"gauntlet",
		] as const) {
			for (const entry of entries(id)) {
				expect(missionHeading(entry)).toBeNull();
			}
		}
	});

	test("a mission keeps its own name", () => {
		const named = entries("missions").filter(
			(entry) => missionHeading(entry) === entry.title
		);
		expect(named.length).toBeGreaterThan(0);
	});

	test("spaces and case do not make a second name", () => {
		const [entry] = entries("expeditions");
		expect(entry).toBeDefined();
		if (!entry) return;
		expect(
			missionHeading({ ...entry, mapLabel: "Big Rock", title: "BigRock" })
		).toBeNull();
		expect(
			missionHeading({
				...entry,
				mapLabel: "Mannworks",
				title: "Mech Mutilation",
			})
		).toBe("Mech Mutilation");
	});
});
