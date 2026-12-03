// The Steam friends panel: the order friends are listed in, the words for
// their status, and what the panel offers for each one.

import type {
	PartyStatus,
	SteamFriend,
	SteamFriendStatus,
} from "@renown/game-data";

import { partyFull, partyMembers } from "./party-roster";

const FRIEND_ORDER: Readonly<Record<SteamFriendStatus, number>> = {
	away: 2,
	in_tf2: 0,
	offline: 3,
	online: 1,
};

export const FRIEND_STATUS_LABELS: Readonly<Record<SteamFriendStatus, string>> =
	{
		away: "Away",
		in_tf2: "In TF2",
		offline: "Offline",
		online: "Online",
	};

/** Friends matching the search, in TF2 first, then online, away, offline. */
export function sortFriends(
	friends: readonly SteamFriend[],
	query: string
): readonly SteamFriend[] {
	const needle = query.trim().toLowerCase();
	return friends
		.filter(
			(friend) => !needle || friend.displayName.toLowerCase().includes(needle)
		)
		.sort(
			(a, b) =>
				FRIEND_ORDER[a.status] - FRIEND_ORDER[b.status] ||
				a.displayName.localeCompare(b.displayName, undefined, {
					sensitivity: "base",
				})
		);
}

export type FriendAction = "in-party" | "invited" | "invite" | "full" | "link";

/**
 * What the friends panel offers for one friend. The party answer is asked
 * for far more often than the friends list, so its members and invites win
 * over the list's `inParty` and `invited`.
 */
export function friendAction(
	friend: SteamFriend,
	status: PartyStatus
): FriendAction {
	if (
		partyMembers(status).some((member) => member.steamId === friend.steamId)
	) {
		return "in-party";
	}
	if (
		status.party?.pending.some((invite) => invite.steamId === friend.steamId)
	) {
		return "invited";
	}
	if (!friend.onRenown) {
		return "link";
	}
	return partyFull(status) ? "full" : "invite";
}
