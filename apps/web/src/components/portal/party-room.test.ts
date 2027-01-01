import { expect, test } from "bun:test";
import type { PartyMember, PartyStatus } from "@renown/game-data";

import type { PartyState } from "../use-party";
import { partyRoom } from "./party-room";

// Who can take an invite back (#936). Example data only: made-up mercs.

const AT = "2026-12-08T08:00:00.000Z";
const INVITED = "76561198000000009";

function member(index: number, fields: Partial<PartyMember>): PartyMember {
	return {
		arrivedAt: null,
		away: false,
		cleared: [],
		displayName: `Example Merc ${index}`,
		image: null,
		leader: false,
		steamId: `76561198${String(index).padStart(9, "0")}`,
		you: false,
		...fields,
	};
}

function withInvite(youLead: boolean, yours: boolean): PartyStatus {
	return {
		generatedAt: AT,
		invites: [],
		lobby: { generatedAt: AT, playlists: [] },
		me: {
			cleared: [],
			displayName: "Example Merc 1",
			image: null,
			steamId: member(1, {}).steamId,
		},
		open: true,
		party: {
			code: "ABCDEFGH",
			id: "example-party",
			members: [
				member(1, { leader: youLead, you: true }),
				member(2, { leader: !youLead }),
			],
			pending: [
				{
					displayName: "Example Merc 9",
					image: null,
					sentAt: AT,
					steamId: INVITED,
					yours,
				},
			],
			selection: { entryIds: [], pick: "chosen" },
		},
		queue: null,
	};
}

/** What the invite's plate offers, with who each press took back. */
function offered(status: PartyStatus) {
	const taken: string[] = [];
	const party = {
		busy: () => false,
		openPanel: () => undefined,
		withdraw: (steamId: string) => {
			taken.push(steamId);
			return Promise.resolve();
		},
	} as unknown as PartyState;
	const place = partyRoom(status, party).open.find((one) => one.pending);
	const actions = place?.actions ?? [];
	for (const action of actions) {
		action.run();
	}
	return { labels: actions.map((action) => action.label), taken };
}

test("who sent an invite can withdraw it, and so can the leader", () => {
	const withdraws = { labels: ["Withdraw invite"], taken: [INVITED] };
	expect(offered(withInvite(false, true))).toEqual(withdraws);
	expect(offered(withInvite(true, false))).toEqual(withdraws);
});

test("another member cannot", () => {
	expect(offered(withInvite(false, false))).toEqual({ labels: [], taken: [] });
});
