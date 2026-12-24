import { describe, expect, test } from "bun:test";

import { endHeldRequests } from "./held-requests";
import { waitForStaffChange } from "./staff-push";

describe("a stop of the API", () => {
	test("answers the game servers' held staff requests at once", async () => {
		const started = performance.now();
		const held = [waitForStaffChange(20_000), waitForStaffChange(20_000)];
		endHeldRequests();
		await Promise.all(held);
		expect(performance.now() - started).toBeLessThan(1000);
	});
});
