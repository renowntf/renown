// The party's matchmaking settings as the site shows them: reading the new
// fields of the party and friends answers, what the friends list offers for a
// friend's party, and which members' ping limits block a match (game-data
// matchmaking-settings.ts). No markup and no requests live here. The rest of
// the party answer is read in party-view.ts.

import type {
	FriendParty,
	PartyInviteMode,
	PartyMember,
	PartyStatus,
	SteamFriend,
} from "@renown/game-data";
import {
	effectivePingLimit,
	isPartyInviteMode,
	isPingLimit,
	pingLimitBlock,
} from "@renown/game-data";

export function parsePingLimit(value: unknown): number | null {
	return isPingLimit(value) ? value : null;
}

export function parseInviteMode(value: unknown): PartyInviteMode | undefined {
	return isPartyInviteMode(value) ? value : undefined;
}

export function parseFriendParty(value: unknown): FriendParty | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const record = value as Record<string, unknown>;
	const mode = parseInviteMode(record.mode);
	const members = record.members;
	return mode && typeof members === "number" && members > 0
		? {
				members: Math.trunc(members),
				mode,
				requested: record.requested === true,
			}
		: null;
}

/**
 * What the friends list offers for a friend's own party:
 * - `join`: join now (their leader lets friends in freely);
 * - `ask`: ask the leader, who accepts or declines;
 * - `asked`: asked already, waiting for the leader;
 * - `invite-only`: only an invite or the invite link gets in.
 * Null when the friend is in no party or in this player's.
 */
export type FriendJoinAction = "join" | "ask" | "asked" | "invite-only";

export function friendJoinAction(
	friend: SteamFriend,
	status: PartyStatus
): FriendJoinAction | null {
	const party = friend.party;
	if (
		!party ||
		status.party?.members.some((member) => member.steamId === friend.steamId)
	) {
		return null;
	}
	if (party.mode === "invite_only") {
		return "invite-only";
	}
	if (party.mode === "request") {
		return party.requested ? "asked" : "ask";
	}
	return "join";
}

/**
 * Each member whose own ping limit keeps the party from a match, with the
 * small note shown by their name ("Limit 80"). Empty when some region suits
 * everyone, or for a player on their own.
 */
export function blockingLimits(
	members: readonly PartyMember[]
): ReadonlyMap<string, string> {
	const block = members.length > 1 ? pingLimitBlock(members) : null;
	return new Map(
		(block?.blockers ?? []).map((member) => [
			member.steamId,
			`Limit ${effectivePingLimit(member.pingLimit)}`,
		])
	);
}
