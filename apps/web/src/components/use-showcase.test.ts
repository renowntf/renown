import { afterEach, beforeAll, describe, expect, test } from "bun:test";

import type { readMyShowcase as ReadMyShowcase } from "./use-showcase";

const KEPT_HERE = ["grade:1"];
const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let readMyShowcase: typeof ReadMyShowcase;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ readMyShowcase } = await import("./use-showcase"));
});

/** A browser that kept a showcase of its own. */
function keepHere(): void {
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: { getItem: () => JSON.stringify(KEPT_HERE) },
	});
}

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "localStorage", before);
	} else {
		Reflect.deleteProperty(globalThis, "localStorage");
	}
});

describe("what the answer about your showcase means", () => {
	test("the API's own showcase is ready, also an empty one", () => {
		keepHere();
		expect(
			readMyShowcase(200, { choices: ["grade:1"], slots: ["grade:1"] })
		).toEqual({
			choices: ["grade:1"],
			slots: ["grade:1"],
			status: "ready",
			synced: true,
		});
		expect(readMyShowcase(200, { choices: [], slots: [] })).toMatchObject({
			slots: [],
			status: "ready",
		});
	});

	test("an API without showcases leaves the one in this browser", () => {
		keepHere();
		expect(readMyShowcase(404, null)).toEqual({
			choices: null,
			slots: KEPT_HERE,
			status: "ready",
			synced: false,
		});
	});

	test("no answer or a bad one is a failure, not an empty shelf", () => {
		keepHere();
		for (const [status, answer] of [
			[0, null],
			[401, null],
			[503, null],
			[200, null],
			[200, { slots: "none" }],
		] as const) {
			expect(readMyShowcase(status, answer)).toEqual({
				choices: null,
				slots: [],
				status: "failed",
				synced: false,
			});
		}
	});
});
