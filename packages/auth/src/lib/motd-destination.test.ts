import { expect, test } from "bun:test";

import { motdDestination } from "./steam-openid-verify";

test("a MOTD ticket lands on the page of its purpose", () => {
	expect(motdDestination({ purpose: "match", runId: "srv1-run42" })).toBe(
		"/match?runId=srv1-run42"
	);
	expect(motdDestination({ purpose: "pick" })).toBe("/pick");
	expect(motdDestination({ purpose: "mastery" })).toBe("/contracts#mastery");
	expect(motdDestination({ purpose: "records" })).toBe("/records");
	expect(motdDestination({ purpose: "portal" })).toBe("/?steam=connected");
	// A match ticket without a usable run id goes home.
	expect(motdDestination({ purpose: "match", runId: "../x" })).toBe(
		"/?steam=connected"
	);
	expect(motdDestination({})).toBe("/?steam=connected");
});
