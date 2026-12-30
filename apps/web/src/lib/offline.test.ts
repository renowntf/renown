import { describe, expect, test } from "bun:test";

import { OFFLINE, reachRenown } from "./offline";

const fails = (error: Error) => () => Promise.reject(error);

describe("reachRenown", () => {
	test("an answer comes through as it is", async () => {
		expect(await reachRenown(() => Promise.resolve(7))).toBe(7);
	});

	test("a lost connection has the site's words, not the browser's", async () => {
		const lost = reachRenown(fails(new TypeError("Failed to fetch")));
		await expect(lost).rejects.toThrow(OFFLINE);
	});

	test("a call the page stopped, and any other error, keep their own", async () => {
		const stopped = new DOMException("The page left", "AbortError");
		await expect(reachRenown(fails(stopped))).rejects.toBe(stopped);
		const refused = new Error("That password is wrong");
		await expect(reachRenown(fails(refused))).rejects.toBe(refused);
	});
});
