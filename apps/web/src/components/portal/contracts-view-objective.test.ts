import { describe, expect, test } from "bun:test";

import { clearObjective } from "./contracts-view-model";

// A mission sheet's objective says what to do, not the mission's name again
// with "clear" after it (#227).
describe("clearObjective", () => {
	test("counts the waves to clear", () => {
		expect(clearObjective(6)).toBe("Clear all 6 waves");
	});

	test("one wave reads as one", () => {
		expect(clearObjective(1)).toBe("Clear its wave");
	});
});
