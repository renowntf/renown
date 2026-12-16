import { expect, test } from "bun:test";

import { motdDestination, withMotdFlag } from "./steam-openid-verify";

test("a MOTD ticket lands on the page of its purpose, marked as in game", () => {
	expect(motdDestination({ purpose: "match", runId: "srv1-run42" })).toBe(
		"/match?runId=srv1-run42&ingame=1"
	);
	expect(motdDestination({ purpose: "pick" })).toBe("/pick?ingame=1");
	expect(motdDestination({ purpose: "mastery" })).toBe(
		"/contracts?ingame=1#mastery"
	);
	expect(motdDestination({ purpose: "records" })).toBe("/records?ingame=1");
	expect(motdDestination({ purpose: "store" })).toBe("/mann-co?ingame=1");
	expect(motdDestination({ purpose: "pass" })).toBe("/pass?ingame=1");
	expect(motdDestination({ purpose: "portal" })).toBe(
		"/?steam=connected&ingame=1"
	);
	expect(motdDestination({ purpose: "join" })).toBe(
		"/?steam=connected&ingame=1"
	);
	// A match ticket without a usable run id goes home.
	expect(motdDestination({ purpose: "match", runId: "../x" })).toBe(
		"/?steam=connected&ingame=1"
	);
	expect(motdDestination({})).toBe("/?steam=connected&ingame=1");
});

test("the MOTD flag goes before the fragment", () => {
	expect(withMotdFlag("/")).toBe("/?ingame=1");
	expect(withMotdFlag("/a?b=1")).toBe("/a?b=1&ingame=1");
	expect(withMotdFlag("/a#c")).toBe("/a?ingame=1#c");
	expect(withMotdFlag("/a?b=1#c")).toBe("/a?b=1&ingame=1#c");
});
