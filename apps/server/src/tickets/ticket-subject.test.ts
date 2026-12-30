import { describe, expect, test } from "bun:test";

import { SHORT_MAX, subjectOf } from "./ticket-model";

describe("subjectOf", () => {
	test("a short first line stays as it is", () => {
		expect(subjectOf("Robots stuck  in spawn\nWave 3")).toBe(
			"Robots stuck in spawn"
		);
		expect(subjectOf("a".repeat(SHORT_MAX))).toBe("a".repeat(SHORT_MAX));
		expect(subjectOf("\nsecond line")).toBe("(no text)");
	});

	test("a long line ends after a whole word", () => {
		const subject = subjectOf(
			"Staff test of the report command: this checks that a report from Discord opens a ticket."
		);
		expect(subject).toBe(
			"Staff test of the report command: this checks that a report from Discord..."
		);
		expect(subject.length).toBeLessThanOrEqual(SHORT_MAX);
	});

	test("one long word is cut at the limit", () => {
		expect(subjectOf("a".repeat(200))).toBe(`${"a".repeat(SHORT_MAX - 3)}...`);
	});
});
