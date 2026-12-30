import { describe, expect, test } from "bun:test";

import { saveTimeZone } from "./save";

describe("saving the time zone", () => {
	test("sends the pick and says it is saved", async () => {
		const sent: unknown[] = [];
		const isSaved = await saveTimeZone((change) => {
			sent.push(change);
			return Promise.resolve({ error: null });
		}, "Asia/Singapore");
		expect(isSaved).toBe(true);
		expect(sent).toEqual([{ timeZone: "Asia/Singapore" }]);
	});

	test("an error answer is not saved", async () => {
		expect(
			await saveTimeZone(
				() => Promise.resolve({ error: { status: 503 } }),
				null
			)
		).toBe(false);
	});

	test("no connection is not saved either, and does not throw", async () => {
		expect(
			await saveTimeZone(
				() => Promise.reject(new TypeError("no network")),
				"Asia/Singapore"
			)
		).toBe(false);
	});
});
