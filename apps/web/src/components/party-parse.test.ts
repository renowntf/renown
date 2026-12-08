import { describe, expect, test } from "bun:test";

import { parsePartyStatus } from "./party-parse";

// A party member's `arrived` (the game server saw them on the party's
// match) is read as sent, and as false when it is missing or not a boolean.
// Example data only.

function answerWith(members: readonly Record<string, unknown>[]) {
	return {
		generatedAt: "2026-12-08T08:00:00.000Z",
		invites: [],
		lobby: { generatedAt: "2026-12-08T08:00:00.000Z", playlists: [] },
		me: { cleared: [], displayName: "Example Merc 1", steamId: "1" },
		open: true,
		party: {
			code: "ABCDEFGH",
			id: "example-party",
			members,
			pending: [],
			selection: { entryIds: [], pick: "chosen" },
		},
		queue: null,
	};
}

describe("party-parse reads who arrived", () => {
	test("true only when the API says true", () => {
		const parsed = parsePartyStatus(
			answerWith([
				{ arrived: true, displayName: "One", steamId: "1" },
				{ arrived: false, displayName: "Two", steamId: "2" },
				{ arrived: "yes", displayName: "Three", steamId: "3" },
				{ displayName: "Four", steamId: "4" },
			])
		);
		expect(parsed?.party?.members.map((member) => member.arrived)).toEqual([
			true,
			false,
			false,
			false,
		]);
	});
});
