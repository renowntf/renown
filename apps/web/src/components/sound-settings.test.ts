import { describe, expect, test } from "bun:test";

import { DEFAULT_SOUND_SETTINGS, parseSoundSettings } from "./sound-settings";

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

	test("anything else gives the defaults", () => {
		expect(parseSoundSettings(null)).toEqual(DEFAULT_SOUND_SETTINGS);
		expect(parseSoundSettings("loud")).toEqual(DEFAULT_SOUND_SETTINGS);
		expect(parseSoundSettings({ master: 7, music: -1 })).toEqual(
			DEFAULT_SOUND_SETTINGS
		);
	});
});
