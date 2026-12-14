import { describe, expect, test } from "bun:test";

import {
	firstHolds,
	GESTURE_RELEASES,
	type MusicHold,
	musicWanted,
} from "./music-holds";
import { DEFAULT_SOUND_SETTINGS } from "./sound-settings";

/** A visit: the holds it starts with, then a click on the site. */
function afterClick(start: MusicHold[], menuShown: boolean): boolean {
	const holds = firstHolds();
	for (const reason of start) {
		holds.add(reason);
	}
	if (menuShown) {
		holds.delete("control");
	}
	for (const reason of GESTURE_RELEASES) {
		holds.delete(reason);
	}
	return musicWanted({
		allowed: true,
		holds,
		settings: DEFAULT_SOUND_SETTINGS,
	});
}

describe("music holds", () => {
	test("the site with its sound menu plays after a click, as before", () => {
		expect(afterClick([], true)).toBe(true);
		// Back from opening TF2: the click brings it back.
		expect(afterClick(["launch"], true)).toBe(true);
	});

	test("the game window stays silent after any click", () => {
		expect(afterClick(["game"], true)).toBe(false);
		expect(afterClick(["game", "launch"], true)).toBe(false);
		expect(GESTURE_RELEASES).not.toContain("game");
	});

	test("a page with no sound menu never plays", () => {
		expect(afterClick([], false)).toBe(false);
		expect(GESTURE_RELEASES).not.toContain("control");
	});

	test("nothing plays before the first click or with sound off", () => {
		const holds = new Set<MusicHold>();
		expect(
			musicWanted({ allowed: false, holds, settings: DEFAULT_SOUND_SETTINGS })
		).toBe(false);
		expect(
			musicWanted({
				allowed: true,
				holds,
				settings: { ...DEFAULT_SOUND_SETTINGS, muted: true },
			})
		).toBe(false);
		expect(
			musicWanted({
				allowed: true,
				holds,
				settings: { ...DEFAULT_SOUND_SETTINGS, music: 0 },
			})
		).toBe(false);
	});
});
