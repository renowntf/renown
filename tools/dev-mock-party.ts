// Parties, Steam friends and the party queue of the mock API (see
// dev-mock-api.ts). Example data only, kept in memory until the mock stops.
//
//   MOCK_PARTY=invited    start with an invite from another example party
//   MOCK_FRIENDS=private  the example merc's Steam friends list is private
//   MOCK_REJOIN=1         the merc's last team holds a slot for them
//   MOCK_PARTY=big        start in a Big Squad party of eight example mercs
//   MOCK_PARTY=handover   the same party, led by an away merc who hands the
//                         lead on after 15 s (dev-mock-party-lead.ts)
//   MOCK_PARTY=ping       a party whose ping limits block a match
//                         (dev-mock-matchmaking.ts)
//
// Join with code: P2RWD9TA joins the example party; any other code is "No
// party has this code", and past 12 tries a minute "Too many tries".
//
// An invited friend who has Renown joins by themselves after 3 seconds, and a
// queue moves from searching to ready in about 20 seconds, so every stage of
// the party bar can be looked at. EXAMPLE DATA: once it is ready, the other
// mercs of the party arrive in the server one at a time, 4 seconds apart,
// leaving out the away ones, and the answer gives each one's `arrivedAt` as
// the API does; the signed-in merc never arrives.
//
// The parts: dev-mock-party-data.ts (the example mercs), -state.ts (what the
// mock remembers), -status.ts (the answer) and -lead.ts (who leads).

import {
	PARTY_MAX_MEMBERS,
	resolveSelection,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import {
	friendFacts,
	friendJoin,
	notePings,
	requests,
} from "./dev-mock-matchmaking";
import { FRIENDS, ME } from "./dev-mock-party-data";
import { applyWant, notePromotion } from "./dev-mock-party-lead";
import {
	clearedOf,
	entries,
	friendsPrivate,
	memberOf,
	newParty,
	state,
} from "./dev-mock-party-state";
import { partyStatus } from "./dev-mock-party-status";

const LEADER_ONLY = "Only the party leader can do that";

/** The example merc's Steam friends, each marked in the party or invited. */
function friendsAnswer(): MockAnswer {
	if (friendsPrivate) {
		return ok({ friends: [], more: 0, problem: "private" });
	}
	const { party } = state;
	const inParty = new Set(party?.members.map((member) => member.steamId));
	const invited = new Set(party?.invites.map((invite) => invite.steamId));
	return ok({
		friends: FRIENDS.map((friend) => ({
			...friend,
			...friendFacts(friend.steamId),
			inParty: inParty.has(friend.steamId),
			invited: invited.has(friend.steamId),
		})),
		more: 0,
		problem: null,
	});
}

/** EXAMPLE DATA: the party of the invite (MOCK_PARTY=invited) the merc joins. */
function invitingParty() {
	const now = Date.now();
	return {
		...newParty(),
		code: "P2RWD9TA",
		id: "00000000-0000-4000-8000-000000000002",
		leaderId: "76561198000000021",
		members: [
			memberOf(
				{
					displayName: "Example Pyro",
					image: null,
					steamId: "76561198000000021",
				},
				now - 60_000
			),
			memberOf(
				{
					displayName: "Example Spy",
					image: null,
					steamId: "76561198000000022",
				},
				now - 50_000
			),
			memberOf(
				{
					displayName: "Example Soldier",
					image: null,
					steamId: "76561198000000023",
				},
				now - 40_000
			),
			memberOf(ME, now),
		],
	};
}

/** As the API: 12 code tries a minute, and only a party's real code joins. */
const CODE_TRIES_PER_MINUTE = 12;
const codeTries: number[] = [];

/** The refusal of a join by code, as the API words it, or null to join. */
function codeRefusal(code: string): MockAnswer | null {
	const now = Date.now();
	while (codeTries.length > 0 && (codeTries[0] ?? now) <= now - 60_000) {
		codeTries.shift();
	}
	if (codeTries.length >= CODE_TRIES_PER_MINUTE) {
		return refuse("Too many tries. Wait a moment.", 429);
	}
	codeTries.push(now);
	const known = [invitingParty().code, state.party?.code];
	return known.includes(code) ? null : refuse("No party has this code", 404);
}

/** Runs one party action: a refusal, or null when it is done. */
function act(action: string, body: Record<string, unknown>): MockAnswer | null {
	const leads = !state.party || state.party.leaderId === ME.steamId;
	switch (action) {
		case "/create":
			state.party ??= newParty();
			return null;
		case "/invite": {
			const friend = FRIENDS.find((entry) => entry.steamId === body.steamId);
			if (!friend?.onRenown) {
				return refuse("That player has no Renown account yet", 409);
			}
			const party = (state.party ??= newParty());
			if (party.members.length + party.invites.length >= PARTY_MAX_MEMBERS) {
				return refuse("The party is full", 409);
			}
			if (!party.invites.some((invite) => invite.steamId === friend.steamId)) {
				party.invites.push({
					displayName: friend.displayName,
					image: friend.image,
					sentAt: Date.now(),
					steamId: friend.steamId,
				});
			}
			return null;
		}
		case "/ping":
			notePings(body);
			return null;
		case "/request": {
			const at = requests.findIndex((entry) => entry.steamId === body.steamId);
			const [asker] = at >= 0 ? requests.splice(at, 1) : [];
			if (asker && body.accept === true && state.party) {
				state.party.members.push(memberOf(asker, Date.now()));
			}
			return null;
		}
		case "/join":
			if (typeof body.code === "string") {
				const refusal = codeRefusal(body.code);
				if (refusal) {
					return refusal;
				}
				if (state.party?.code === body.code) {
					return null;
				}
			}
			if (typeof body.friend === "string") {
				const answer = friendJoin(body.friend);
				if (answer === "asked") {
					return null;
				}
				if (answer !== "join") {
					return refuse(answer, 403);
				}
			}
			state.incoming = false;
			state.queue = null;
			state.party = invitingParty();
			return null;
		case "/decline":
			state.incoming = false;
			return null;
		case "/leave":
			state.party = null;
			state.queue = null;
			return null;
		case "/kick": {
			const { party } = state;
			if (!(party && leads)) {
				return refuse(LEADER_ONLY, 403);
			}
			party.members = party.members.filter(
				(member) =>
					member.steamId !== body.steamId || member.steamId === ME.steamId
			);
			party.invites = party.invites.filter(
				(invite) => invite.steamId !== body.steamId
			);
			return null;
		}
		case "/promote": {
			const { party } = state;
			if (!(party && leads)) {
				return refuse(LEADER_ONLY, 403);
			}
			if (party.members.some((member) => member.steamId === body.steamId)) {
				notePromotion(party, String(body.steamId));
				party.leaderId = String(body.steamId);
			}
			return null;
		}
		case "/want": {
			const ids = entries().map((entry) => entry.id);
			const error = applyWant(state.party, ME.steamId, body, ids);
			return error ? refuse(error, 409) : null;
		}
		case "/selection":
			if (!leads) {
				return refuse(LEADER_ONLY, 403);
			}
			state.party ??= newParty();
			state.party.selection = {
				entryIds: Array.isArray(body.entryIds) ? body.entryIds.map(String) : [],
				pick: body.pick === "uncompleted" ? "uncompleted" : "chosen",
			};
			state.queue = null;
			return null;
		case "/queue": {
			if (!leads) {
				return refuse(LEADER_ONLY, 403);
			}
			notePings(body);
			const selection = state.party?.selection ?? {
				entryIds: [],
				pick: "chosen" as const,
			};
			const members = state.party?.members ?? [memberOf(ME, 0)];
			const resolved = resolveSelection(
				selection,
				entries().map((entry) => entry.id),
				members.map((member) => clearedOf(member.steamId))
			);
			state.queue = { entryIds: [...resolved.entryIds], joinedAt: Date.now() };
			return null;
		}
		case "/queue/leave":
			state.queue = null;
			return null;
		// The page is closing: the mock's mercs wait for nobody.
		case "/closed":
			return null;
		default:
			return refuse("Not in the mock API", 404);
	}
}

/** Answers a party or friends request, or null when the path is another one. */
export async function handleMockParty(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (
		!(
			pathname === "/api/renown/friends" ||
			pathname.startsWith("/api/renown/party")
		)
	) {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (pathname === "/api/renown/friends") {
		return friendsAnswer();
	}
	if (request.method === "GET") {
		return ok(partyStatus());
	}
	const action = pathname.slice("/api/renown/party".length);
	return act(action, await readJsonBody(request)) ?? ok(partyStatus());
}
