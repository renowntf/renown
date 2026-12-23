import { describe, expect, test } from "bun:test";

import { withPlaying } from "./party-presence";
import {
	MEMBER_AWAY_MS,
	MEMBER_GONE_MS,
	pruneParty,
	type StoredParty,
} from "./party-rules";

// Example data only: the mercs below are made up.

const NOW = Date.parse("2026-12-01T04:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms);

/** A party whose members' sites last asked this long ago. */
function party(seen: Readonly<Record<string, number>>): StoredParty {
	const steamIds = Object.keys(seen);
	return {
		_id: "party-1",
		code: "K7MV3QXR",
		createdAt: ago(600_000),
		expiresAt: ago(-3_600_000),
		inviteIds: [],
		invites: [],
		leaderId: steamIds[0] ?? "",
		memberIds: steamIds,
		members: steamIds.map((steamId) => ({
			activeAt: ago(seen[steamId] ?? 0),
			displayName: `Example ${steamId}`,
			image: null,
			joinedAt: ago(600_000),
			seenAt: ago(seen[steamId] ?? 0),
			steamId,
			userId: `user-${steamId}`,
		})),
		selection: { entryIds: [], pick: "chosen" },
		updatedAt: ago(0),
	};
}

describe("party members who play in TF2 with no site open", () => {
	test("stay in the party, shown as away (#221)", () => {
		const stored = party({ gone: MEMBER_GONE_MS, here: 0, lead: 900_000 });
		const playing = withPlaying(stored, new Map([["lead", NOW - 5000]]), NOW);
		expect(playing.members.map((member) => member.seenAt.getTime())).toEqual([
			NOW - MEMBER_GONE_MS,
			NOW,
			NOW - MEMBER_AWAY_MS,
		]);
		expect(pruneParty(playing, NOW)?.memberIds).toEqual(["here", "lead"]);
	});

	test("a site that asked later than the server synced counts", () => {
		const stored = party({ lead: 60_000 });
		const playing = withPlaying(
			stored,
			new Map([["lead", NOW - 200_000]]),
			NOW
		);
		expect(playing).toEqual(stored);
	});
});
