import { describe, expect, test } from "bun:test";

import { isGameFound } from "./game-found";

describe("isGameFound", () => {
	test("no queue and no match: the music may play", () => {
		expect(isGameFound(null, null, false)).toBe(false);
		expect(isGameFound(undefined, undefined, false)).toBe(false);
	});

	test("still searching: the music may play", () => {
		expect(isGameFound({ stage: "searching" }, null, false)).toBe(false);
		expect(isGameFound(null, { stage: "searching" }, false)).toBe(false);
	});

	test("a game found in the party queue holds it", () => {
		for (const stage of ["starting", "preparing", "ready"]) {
			expect(isGameFound({ stage }, null, false)).toBe(true);
		}
	});

	test("a game found for the lobby ticket holds it", () => {
		for (const stage of ["starting", "ready"]) {
			expect(isGameFound(null, { stage }, false)).toBe(true);
		}
	});

	test("playing a match holds it, queue or not", () => {
		expect(isGameFound(null, null, true)).toBe(true);
		expect(isGameFound({ stage: "searching" }, null, true)).toBe(true);
	});
});
