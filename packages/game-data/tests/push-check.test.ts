import { describe, expect, test } from "bun:test";

import {
	differences,
	type Shown,
	testMessage,
	throwawayKeys,
} from "../../../tools/push-check-message";

// What the live check of the browser notifications (tools/push-check.ts)
// sends, and when it calls the notification it reads back the right one.

const KEY = /^[A-Za-z0-9_-]+$/;
const TAG = /^n_[A-Za-z0-9_-]{24}$/;
const MADE = new Date("2026-12-30T12:00:00.000Z");

const message = testMessage(MADE);
const shown: Shown = {
	body: message.body,
	id: message.tag,
	tag: message.tag,
	title: message.title,
	url: message.url,
};

describe("the test message", () => {
	test("has a ready match's fields and says it is a test", () => {
		expect(message).toEqual({
			at: MADE.toISOString(),
			body: "This is a test by the Renown team. No match was found.",
			tag: message.tag,
			title: "Your match is ready! (test)",
			url: "/play",
		});
		expect(message.tag).toMatch(TAG);
	});

	test("is a new event each time", () => {
		expect(testMessage(MADE).tag).not.toBe(message.tag);
	});
});

describe("what shows", () => {
	test("is right when it is the message, once", () => {
		expect(differences(message, [shown])).toEqual([]);
	});

	test("is wrong when nothing shows or it shows twice", () => {
		expect(differences(message, [])).toEqual(["0 notifications show, not 1"]);
		expect(differences(message, [shown, shown])).toEqual([
			"2 notifications show, not 1",
		]);
	});

	test("is wrong with another title, link or tag, and says which", () => {
		expect(
			differences(message, [{ ...shown, title: "Renown", url: "/" }])
		).toEqual([
			`title is "Renown", not "${message.title}"`,
			`url is "/", not "/play"`,
		]);
		expect(differences(message, [{ ...shown, tag: "" }])).toHaveLength(1);
	});
});

describe("the key pair of a run", () => {
	test("has the lengths the API asks and is never the same", () => {
		const { privateKey, publicKey } = throwawayKeys();
		expect(Buffer.from(privateKey, "base64url")).toHaveLength(32);
		expect(Buffer.from(publicKey, "base64url")).toHaveLength(65);
		expect(KEY.test(privateKey) && KEY.test(publicKey)).toBe(true);
		expect(throwawayKeys().publicKey === publicKey).toBe(false);
	});
});
