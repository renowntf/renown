import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { readReportDraft, saveReportDraft } from "./report-draft";

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
const KEY = "rn-report-draft:ada";
const ID = "00000000-0000-4000-8000-000000000001";

let kept: Map<string, string>;

beforeEach(() => {
	kept = new Map();
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			sessionStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, text: string) => kept.set(key, text),
			},
		},
		writable: true,
	});
});

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

describe("The report form's draft", () => {
	test("keeps its id over a refresh, until it is sent", () => {
		const draft = {
			category: "bug",
			id: ID,
			text: "The page is empty",
		} as const;
		saveReportDraft("ada", draft);
		expect(readReportDraft("ada")).toEqual(draft);
		// Another account on this tab, or a guest, does not see it.
		expect(readReportDraft("ben")).toBeNull();
		expect(readReportDraft(null)).toBeNull();
		saveReportDraft("ada", null);
		expect(readReportDraft("ada")).toBeNull();
	});

	test("a draft from before the id gets one, and keeps that one", () => {
		kept.set(KEY, JSON.stringify({ category: "bug", text: "Example" }));
		const first = readReportDraft("ada");
		expect(first?.text).toBe("Example");
		expect(first?.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(readReportDraft("ada")?.id).toBe(first?.id as string);
	});

	test("what is no draft is left out", () => {
		for (const value of ["{", "null", '{"category":"spam","text":"x"}']) {
			kept.set(KEY, value);
			expect(readReportDraft("ada")).toBeNull();
		}
	});
});
