import { describe, expect, test } from "bun:test";

import {
	isOwnRecord,
	portalRecord,
	recordFailed,
	recordState,
} from "./record-state";

const LOADING = { failed: false, online: true };

describe("whether the visitor's record is on screen", () => {
	test("it is loading until the API answers", () => {
		expect(recordState(false, LOADING)).toBe("loading");
		expect(recordState(true, LOADING)).toBe("ready");
	});

	test("a failed load is an error, and no network is offline", () => {
		expect(recordState(false, { failed: true, online: true })).toBe("error");
		expect(recordState(false, { failed: true, online: false })).toBe("offline");
		expect(recordFailed("error")).toBe(true);
		expect(recordFailed("offline")).toBe(true);
		expect(recordFailed("loading")).toBe(false);
	});

	test("a record that is on screen stays there when a later load fails", () => {
		expect(recordState(true, { failed: true, online: false })).toBe("ready");
	});

	test("it is the visitor's own only for the merc it was asked for", () => {
		const one = { authPending: false, recordFor: "one", userId: "one" };
		expect(isOwnRecord(one)).toBe(true);
		expect(isOwnRecord({ ...one, authPending: true })).toBe(false);
		expect(isOwnRecord({ ...one, recordFor: undefined })).toBe(false);
		// Signed out, or somebody else signed in, before the next answer.
		expect(isOwnRecord({ ...one, userId: null })).toBe(false);
		expect(isOwnRecord({ ...one, userId: "two" })).toBe(false);
		expect(isOwnRecord({ ...one, recordFor: null, userId: null })).toBe(true);
	});

	test("the screens get the way to try again", () => {
		let asked = 0;
		const record = portalRecord(false, {
			failed: true,
			online: true,
			retry: () => {
				asked += 1;
			},
		});
		record.retry();
		expect(record.state).toBe("error");
		expect(asked).toBe(1);
	});
});
