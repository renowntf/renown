import { describe, expect, test } from "bun:test";

import { lockerRefusal, meStateOf, purseWords } from "./me-words";

// R-07: the Locker and the Store say the same words about your cosmetics, and
// an account without Steam is told to link it, never "unavailable".

describe("me-words", () => {
	test("each answer has one state", () => {
		expect(meStateOf({ status: "loading" })).toBe("loading");
		expect(meStateOf({ data: {}, status: "ready" })).toBe("ready");
		expect(meStateOf({ feature: "locker", status: "steam" })).toBe("steam");
		expect(meStateOf({ status: "missing" })).toBe("down");
		expect(meStateOf({ status: "error" })).toBe("down");
	});

	test("the purse never counts forever for an account without Steam", () => {
		expect(purseWords(false, "loading")).toBe("Sign in to see it");
		expect(purseWords(true, "loading")).toBe("Counting metal");
		expect(purseWords(true, "steam")).toBe("Link Steam to see it");
		expect(purseWords(true, "down")).toBe("Metal unavailable");
	});

	test("buying without Steam says to link it", () => {
		expect(lockerRefusal("ready")).toBeNull();
		expect(lockerRefusal("steam")).toBe(
			"Link your Steam account to use the Locker"
		);
		expect(lockerRefusal("down")).toBe("Your locker is unavailable right now");
	});
});
