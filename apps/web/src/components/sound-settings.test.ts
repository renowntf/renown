import { describe, expect, test } from "bun:test";

import {
	DEFAULT_SOUND_SETTINGS,
	parseSoundSettings,
	soundFromOtherTab,
} from "./sound-settings";

describe("sound settings", () => {
	test("an old saved level becomes the Effects level", () => {
		expect(parseSoundSettings({ muted: true, volume: 0.3 })).toEqual({
			effects: 0.3,
			master: 1,
			music: DEFAULT_SOUND_SETTINGS.music,
			muted: true,
		});
	});

	test("new settings are read as saved", () => {
		const saved = { effects: 0.2, master: 0.5, music: 0, muted: false };
		expect(parseSoundSettings(saved)).toEqual(saved);
	});

	test("a change in another tab is followed (#1155)", () => {
		const saved = { effects: 0.2, master: 0.5, music: 0, muted: true };
		const newValue = JSON.stringify(saved);
		expect(soundFromOtherTab({ key: "renown:sound", newValue })).toEqual(saved);
		expect(soundFromOtherTab({ key: "renown:low-perf", newValue })).toBeNull();
		// The storage was cleared, or holds something else.
		for (const event of [
			{ key: null, newValue: null },
			{ key: "renown:sound", newValue: null },
			{ key: "renown:sound", newValue: "{" },
		]) {
			expect(soundFromOtherTab(event)).toEqual(DEFAULT_SOUND_SETTINGS);
		}
	});

	test("anything else gives the defaults", () => {
		expect(parseSoundSettings(null)).toEqual(DEFAULT_SOUND_SETTINGS);
		expect(parseSoundSettings("loud")).toEqual(DEFAULT_SOUND_SETTINGS);
		expect(parseSoundSettings({ master: 7, music: -1 })).toEqual(
			DEFAULT_SOUND_SETTINGS
		);
	});
});
