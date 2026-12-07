import { describe, expect, test } from "bun:test";

import {
	itemActionsShown,
	lockerRefusal,
	meStateOf,
	purseWords,
} from "./me-words";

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

	test("without Steam an item adds no second ask: no Buy, no reason", () => {
		expect(itemActionsShown("steam")).toBe(false);
		expect(itemActionsShown("ready")).toBe(true);
		expect(itemActionsShown("loading")).toBe(true);
		expect(itemActionsShown("down")).toBe(true);
	});

	test("why an item cannot be bought yet", () => {
		expect(lockerRefusal("ready")).toBeNull();
		expect(lockerRefusal("loading")).toBe("Your metal is still loading");
		expect(lockerRefusal("down")).toBe("Your locker is unavailable right now");
	});
});
