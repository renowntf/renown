import { beforeEach, describe, expect, test } from "bun:test";

import { restStaff, STAFF_REST_MS, staffRests, wakeStaff } from "./staff-rest";

describe("The staff shield after a refusal", () => {
	beforeEach(() => {
		wakeStaff();
	});

	test("asks as usual when nothing was refused", () => {
		expect(staffRests(0)).toBe(false);
		expect(wakeStaff()).toBe(false);
	});

	test("asks nothing for ten minutes, then once more", () => {
		restStaff(1000);
		expect(staffRests(1000)).toBe(true);
		expect(staffRests(1000 + STAFF_REST_MS - 1)).toBe(true);
		expect(staffRests(1000 + STAFF_REST_MS)).toBe(false);
	});

	test("asks at once when the admin pages open", () => {
		restStaff(1000);
		expect(wakeStaff()).toBe(true);
		expect(staffRests(1001)).toBe(false);
		// Only the answer that ended the rest says so.
		expect(wakeStaff()).toBe(false);
	});
});
