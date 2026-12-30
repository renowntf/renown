import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	chatDraftKey,
	readAccountDraft,
	readDraft,
	saveAccountDraft,
	saveDraft,
	staffDraftKey,
} from "./tab-draft";

const before = Object.getOwnPropertyDescriptor(globalThis, "window");

function standIn(sessionStorage: unknown) {
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { sessionStorage },
		writable: true,
	});
}

let kept: Map<string, string>;

beforeEach(() => {
	kept = new Map();
	standIn({
		getItem: (key: string) => kept.get(key) ?? null,
		removeItem: (key: string) => kept.delete(key),
		setItem: (key: string, text: string) => kept.set(key, text),
	});
});

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

describe("a draft in the tab", () => {
	test("is there again after a refresh, until it is sent", () => {
		saveDraft("a", "need a medic");
		expect(readDraft("a")).toBe("need a medic");
		saveDraft("a", "");
		expect(readDraft("a")).toBe("");
		expect(kept.size).toBe(0);
	});

	test("is not kept without a key", () => {
		saveDraft(undefined, "need a medic");
		expect(readDraft(undefined)).toBe("");
		expect(kept.size).toBe(0);
	});

	test("a browser that refuses storage does not stop the field", () => {
		standIn(null);
		expect(() => saveDraft("a", "need a medic")).not.toThrow();
		expect(readDraft("a")).toBe("");
	});
});

describe("a form's draft", () => {
	test("is only for the account that typed it, and a guest has their own", () => {
		saveAccountDraft("form", "u1", "why I want to help");
		expect(readAccountDraft("form", "u1")).toBe("why I want to help");
		expect(readAccountDraft("form", "u2")).toBe("");
		expect(readAccountDraft("form", null)).toBe("");
		saveAccountDraft("form", null, "typed as a guest");
		expect(readAccountDraft("form", "u1")).toBe("why I want to help");
		expect(readAccountDraft("form", null)).toBe("typed as a guest");
		saveAccountDraft("form", "u1", "");
		expect(readAccountDraft("form", "u1")).toBe("");
	});

	test("from before drafts had an owner is taken away, not shown", () => {
		saveDraft("form", "from another account");
		expect(readAccountDraft("form", "u1")).toBe("");
		expect(kept.has("form")).toBe(false);
	});
});

describe("the chat's draft key", () => {
	test("each account and each room has its own", () => {
		const keys = [
			chatDraftKey("1", null),
			chatDraftKey("1", "p1"),
			chatDraftKey("1", "p2"),
			chatDraftKey("2", null),
		];
		expect(new Set(keys).size).toBe(4);
	});

	test("a guest has none", () => {
		expect(chatDraftKey(null, null)).toBeUndefined();
		expect(chatDraftKey(undefined, "p1")).toBeUndefined();
	});
});

describe("the staff answer's draft key", () => {
	test("each ticket and each staff member has its own", () => {
		saveDraft(staffDraftKey("ada", 1042), "We are looking");
		expect(readDraft(staffDraftKey("ada", 1042))).toBe("We are looking");
		expect(readDraft(staffDraftKey("ada", 1043))).toBe("");
		expect(readDraft(staffDraftKey("ben", 1042))).toBe("");
	});

	test("without a staff session nothing is kept", () => {
		expect(staffDraftKey(undefined, 1042)).toBeUndefined();
	});
});
