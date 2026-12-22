import { describe, expect, test } from "bun:test";

import {
	isPushCategory,
	PUSH_CATEGORIES,
	PUSH_DEFAULTS,
	parsePushAnswer,
	pushSettingsOf,
} from "../src/notification-push";

describe("browser notification switches", () => {
	test("start with what waits for the merc", () => {
		const on = PUSH_CATEGORIES.filter((category) => PUSH_DEFAULTS[category]);
		expect(on).toEqual(["party", "items", "announcements"]);
		expect(pushSettingsOf(undefined)).toEqual({ ...PUSH_DEFAULTS });
	});

	test("read a stored value and drop what is not a switch", () => {
		expect(
			pushSettingsOf({ community: "yes", other: true, party: false })
		).toEqual({ ...PUSH_DEFAULTS, party: false });
	});

	test("leave out trades until something sends one", () => {
		expect(isPushCategory("trades")).toBe(false);
		expect(isPushCategory("party")).toBe(true);
	});

	test("an answer without a key is no answer", () => {
		expect(parsePushAnswer({ settings: {} })).toBeNull();
		expect(parsePushAnswer({ publicKey: "", settings: {} })).toBeNull();
		expect(parsePushAnswer(null)).toBeNull();
		expect(parsePushAnswer({ publicKey: "key", settings: {} })).toEqual({
			publicKey: "key",
			settings: { ...PUSH_DEFAULTS },
		});
	});
});
