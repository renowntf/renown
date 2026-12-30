import { describe, expect, test } from "bun:test";

import { parsePartyStatus } from "./party-parse";

// A party member's `arrivedAt` (when their game client joined the party's
// server) is kept when it is a real ISO 8601 UTC time, and null otherwise.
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

describe("party-parse reads when each member arrived", () => {
	test("a valid ISO time is kept, anything else is null", () => {
		const sent: readonly unknown[] = [
			"2026-12-08T08:00:03.000Z",
			"2026-12-08T08:00:03Z",
			undefined,
			null,
			1_796_716_803_000,
			"yesterday",
			"",
			"2026-12-08",
			"2026-12-08 08:00:03",
			"2026-02-30T08:00:00.000Z",
			"2026-12-08T08:00:03.000+08:00",
			true,
		];
		const parsed = parsePartyStatus(
			answerWith(
				sent.map((arrivedAt, index) => ({
					...(arrivedAt === undefined ? {} : { arrivedAt }),
					displayName: `Example Merc ${index + 1}`,
					steamId: String(index + 1),
				}))
			)
		);
		expect(parsed?.party?.members.map((member) => member.arrivedAt)).toEqual([
			"2026-12-08T08:00:03.000Z",
			"2026-12-08T08:00:03Z",
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
			null,
		]);
	});

	test("the old `arrived` flag is not read", () => {
		const parsed = parsePartyStatus(
			answerWith([{ arrived: true, displayName: "One", steamId: "1" }])
		);
		expect(parsed?.party?.members[0]?.arrivedAt).toBeNull();
		expect(parsed?.party?.members[0]).not.toHaveProperty("arrived");
	});
});

test("an invite is the reader's own only when the API says so (#936)", () => {
	const answer = answerWith([{ displayName: "One", steamId: "1" }]);
	const parsed = parsePartyStatus({
		...answer,
		party: {
			...answer.party,
			pending: [
				{ displayName: "Two", steamId: "2", yours: true },
				{ displayName: "Three", steamId: "3", yours: false },
				{ displayName: "Four", steamId: "4" },
			],
		},
	});
	const yours = parsed?.party?.pending.map((invite) => invite.yours);
	expect(yours).toEqual([true, undefined, undefined]);
});
