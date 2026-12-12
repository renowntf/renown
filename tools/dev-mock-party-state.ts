// The party mock's state (see dev-mock-party.ts): the example merc's party,
// the party queue and the invite waiting for them, kept in memory until the
// mock stops, and the example parties the MOCK_PARTY scenarios start with.
// EXAMPLE DATA ONLY.

import type { QueueSelection } from "../packages/game-data/src/index";
import {
	getPortalSnapshot,
	PARTY_MAX_MEMBERS,
} from "../packages/game-data/src/index";
import { PING_SCENARIO } from "./dev-mock-matchmaking";
import { FRIENDS, ME } from "./dev-mock-party-data";
import {
	AWAY_LEADER,
	HANDOVER_SCENARIO,
	seedWants,
	settleLead,
} from "./dev-mock-party-lead";

export type Member = {
	displayName: string;
	image: string | null;
	joinedAt: number;
	steamId: string;
	wants?: string[];
};

export type MockParty = {
	code: string;
	id: string;
	invites: {
		displayName: string;
		image: string | null;
		sentAt: number;
		steamId: string;
	}[];
	handover?: Parameters<typeof settleLead>[0]["handover"];
	leaderId: string;
	members: Member[];
	selection: QueueSelection;
};

/** What the mock remembers between requests. */
export const state: {
	/** An invite from another example party waits for the merc. */
	incoming: boolean;
	party: MockParty | null;
	queue: { entryIds: string[]; joinedAt: number } | null;
} = {
	incoming: process.env.MOCK_PARTY === "invited",
	party: null,
	queue: null,
};

export const friendsPrivate = process.env.MOCK_FRIENDS === "private";
/** With MOCK_REJOIN=1, the example merc's last team holds a slot for 5 minutes. */
export const rejoinUntil =
	process.env.MOCK_REJOIN === "1" ? Date.now() + 300_000 : null;

/** The entries of every playlist this round. */
export function entries() {
	return getPortalSnapshot(new Date()).playlists.flatMap(
		(playlist) => playlist.current.entries
	);
}

/** Each example merc has cleared a few of the current entries this round
 * (0), and a few more only in an earlier round (1): open again. */
export function clearedOf(steamId: string, round: 0 | 1 = 0): string[] {
	const ids = entries().map((entry) => entry.id);
	const seed = Number(steamId.slice(-2));
	return ids.filter((_, index) => (index * 7 + seed) % 3 === round);
}

/** A party member made of a merc, who joined at that time. */
export function memberOf(
	merc: Pick<Member, "displayName" | "image" | "steamId">,
	joinedAt: number
): Member {
	return {
		displayName: merc.displayName,
		image: merc.image,
		joinedAt,
		steamId: merc.steamId,
	};
}

export function newParty(): MockParty {
	return {
		code: "K7MV3QXR",
		id: "00000000-0000-4000-8000-000000000001",
		invites: [],
		leaderId: ME.steamId,
		members: [memberOf(ME, Date.now())],
		selection: { entryIds: [], pick: "chosen" },
	};
}

// MOCK_PARTY=ping: you, Example Heavy and Example Medic.
if (PING_SCENARIO) {
	const party = newParty();
	party.members.push(
		...FRIENDS.slice(0, 2).map((friend) => memberOf(friend, Date.now()))
	);
	state.party = party;
}

/** The example mercs of MOCK_PARTY=big past the friends, in the order they
 * join: a party of eight, then up to the most a party holds. */
const BIG_EXTRAS = [
	{ displayName: "Example Pyro", image: null, steamId: "76561198000000099" },
	{ displayName: "Example Spy", image: null, steamId: "76561198000000022" },
	{ displayName: "Example Heavy 2", image: null, steamId: "76561198000000023" },
];

// MOCK_PARTY=big: eight mercs, more than a stock team of six.
// MOCK_PARTY_SIZE=<2 to 10> sizes it, for checking the lobby at every size.
if (process.env.MOCK_PARTY === "big" || HANDOVER_SCENARIO) {
	const joined = Date.now();
	const party = newParty();
	const size = Math.min(
		PARTY_MAX_MEMBERS,
		Math.max(2, Number(process.env.MOCK_PARTY_SIZE) || 8)
	);
	party.members.push(
		...[...FRIENDS, ...BIG_EXTRAS]
			.slice(0, size - 1)
			.map((merc) => memberOf(merc, joined))
	);
	seedWants(party.members, entries());
	if (HANDOVER_SCENARIO) {
		party.leaderId = AWAY_LEADER;
	}
	state.party = party;
}

/** Invited friends who have Renown say yes after 3 seconds. */
export function settle() {
	const { party } = state;
	if (!party) {
		return;
	}
	settleLead(party, ME.steamId);
	for (const invite of [...party.invites]) {
		if (
			Date.now() - invite.sentAt > 3000 &&
			party.members.length < PARTY_MAX_MEMBERS
		) {
			party.invites = party.invites.filter((entry) => entry !== invite);
			party.members.push(memberOf(invite, Date.now()));
		}
	}
}
