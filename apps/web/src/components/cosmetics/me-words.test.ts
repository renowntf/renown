import { describe, expect, test } from "bun:test";

import {
	bookOwnedNote,
	itemActionsShown,
	lockerRefusal,
	meStateOf,
	notBoughtWords,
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
		expect(purseWords(true, "loading")).toBe("Counting bars");
		expect(purseWords(true, "steam")).toBe("Link Steam to see it");
		expect(purseWords(true, "down")).toBe("Bars unavailable");
	});

	test("only a refusal says that no bars were spent", () => {
		expect(notBoughtWords({ refused: null })).toBe(
			"Mann Co. could not complete that order. No bars were spent."
		);
		expect(notBoughtWords("unsure")).not.toContain("No bars were spent");
		expect(notBoughtWords("unsure")).toContain("answer got lost");
	});

	test("a refusal says why, as whole sentences", () => {
		expect(notBoughtWords({ refused: "Close your trade first." })).toBe(
			"Mann Co. could not complete that order. Close your trade first. No bars were spent."
		);
		expect(notBoughtWords({ refused: "Not enough bars" })).toBe(
			"Mann Co. could not complete that order. Not enough bars. No bars were spent."
		);
	});

	test("the Collector's Book asks an account without Steam to link it", () => {
		expect(bookOwnedNote(true, "steam")).toBe(
			"Link Steam to see what you own. Until then every item here shows as missing."
		);
		expect(bookOwnedNote(true, "steam")).not.toContain("did not open");
		expect(bookOwnedNote(true, "ready")).toBeNull();
		expect(bookOwnedNote(true, "down")).toContain("did not open");
		expect(bookOwnedNote(false, "loading")).toContain("Sign in with Steam");
	});

	test("without Steam an item adds no second ask: no Buy, no reason", () => {
		expect(itemActionsShown("steam")).toBe(false);
		expect(itemActionsShown("ready")).toBe(true);
		expect(itemActionsShown("loading")).toBe(true);
		expect(itemActionsShown("down")).toBe(true);
	});

	test("why an item cannot be bought yet", () => {
		expect(lockerRefusal("ready")).toBeNull();
		expect(lockerRefusal("loading")).toBe("Your bars are still loading");
		expect(lockerRefusal("down")).toBe("Your locker is unavailable right now");
	});
});
