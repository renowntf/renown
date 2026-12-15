import { describe, expect, test } from "bun:test";

import { eventTopicAccess, parsePresenceEvent } from "../src/events";

describe("the presence push", () => {
	test("rides on the merc's own queue topic", () => {
		expect(eventTopicAccess("queue:me")).toBe("self");
	});

	test("reads a push and nothing else", () => {
		expect(
			parsePresenceEvent({ inGame: true, serverId: "missions-01" })
		).toEqual({ inGame: true, serverId: "missions-01" });
		expect(parsePresenceEvent({ inGame: "yes", serverId: "missions-01" })).toBe(
			null
		);
		expect(parsePresenceEvent({ inGame: false })).toBe(null);
		expect(parsePresenceEvent(null)).toBe(null);
	});
});
