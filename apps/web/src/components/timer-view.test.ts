import { describe, expect, test } from "bun:test";

import { parseTimerRun } from "@/components/timer-parse";

describe("parseTimerRun", () => {
	test("refuses an answer that is not an object", () => {
		expect(parseTimerRun(null)).toBeNull();
	});
});
