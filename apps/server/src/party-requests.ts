import type { FriendParty, PartyInviteMode } from "@renown/game-data";

import {
	openRequests,
	type StoredParty,
	type StoredPartyRequest,
} from "./party-rules";

// Joining a friend's party from the friends list, as pure functions. The
// party leader's invite mode (game-data matchmaking-settings.ts) decides:
// `freely` lets the friend in, `request` makes it a request the leader
// answers, `invite_only` refuses. An invite or the invite link always works.

/** What a join from the friends list comes to. */
export type FriendJoin =
	| { kind: "join" }
	| { kind: "request" }
	| { kind: "refuse"; message: string };

export const INVITE_ONLY_MESSAGE =
	"That party is invite only. Ask for an invite or the invite link.";

/** What a friend's join comes to under the leader's mode. */
export function friendJoin(
	mode: PartyInviteMode,
	/** True when the party already invited this player. */
	invited: boolean
): FriendJoin {
	if (invited || mode === "freely") {
		return { kind: "join" };
	}
	return mode === "request"
		? { kind: "request" }
		: { kind: "refuse", message: INVITE_ONLY_MESSAGE };
}

/** The party with the player's request, made now or kept as it was. */
export function withRequest(
	party: StoredParty,
	player: Omit<StoredPartyRequest, "sentAt">,
	now: number
): StoredParty {
	const open = openRequests(party, now);
	if (open.some((request) => request.steamId === player.steamId)) {
		return { ...party, requests: open };
	}
	return {
		...party,
		requests: [...open, { ...player, sentAt: new Date(now) }],
	};
}

/** The party without the player's request. */
export function withoutRequest(
	party: StoredParty,
	steamId: string,
	now: number
): StoredParty {
	return {
		...party,
		requests: openRequests(party, now).filter(
			(request) => request.steamId !== steamId
		),
	};
}

/** A friend's party as the friends list shows it to `viewerId`. */
export function friendParty(
	party: StoredParty,
	mode: PartyInviteMode,
	viewerId: string,
	now: number
): FriendParty {
	return {
		members: party.members.length,
		mode,
		requested: openRequests(party, now).some(
			(request) => request.steamId === viewerId
		),
	};
}
