import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { keepWantsPerson, wantsPersonIn } from "./support-person";

const before = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeEach(() => {
	const kept = new Map<string, string>();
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

describe("Talk to a person before the first message", () => {
	test("is still chosen after a refresh, until the message is sent", () => {
		expect(wantsPersonIn("ada")).toBe(false);
		keepWantsPerson("ada", true);
		expect(wantsPersonIn("ada")).toBe(true);
		keepWantsPerson("ada", false);
		expect(wantsPersonIn("ada")).toBe(false);
	});

	test("another account in the same tab did not choose it", () => {
		keepWantsPerson("ada", true);
		expect(wantsPersonIn("ben")).toBe(false);
	});
});
