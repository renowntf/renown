"use client";

// Joining a friend's party from the friends list, as their leader's invite
// mode allows (party-settings-view.ts): Join, Ask to join, Asked, or a tag
// that the party is invite only.

import type { PartyStatus, SteamFriend } from "@renown/game-data";

import { friendJoinAction } from "../party-settings-view";
import type { PartyState } from "../use-party";

export function FriendJoinButton({
	friend,
	party,
	status,
}: {
	friend: SteamFriend;
	party: PartyState;
	status: PartyStatus;
}) {
	const action = friendJoinAction(friend, status);
	if (!action) {
		return null;
	}
	if (action === "invite-only") {
		return (
			<span
				className="rn-tag"
				title="Their party is invite only. Ask them for an invite or the invite link."
			>
				Invite only
			</span>
		);
	}
	if (action === "asked") {
		return (
			<span className="rn-tag" title="Waiting for their party leader">
				Asked
			</span>
		);
	}
	const ask = action === "ask";
	const busy = party.busy(`join-friend:${friend.steamId}`);
	return (
		<button
			className="rn-btn rn-btn--sm"
			disabled={busy}
			onClick={() =>
				void party.joinFriend(friend.steamId, friend.displayName, ask)
			}
			title={
				ask
					? "Their party leader accepts or declines"
					: `Join ${friend.displayName}'s party`
			}
			type="button"
		>
			{busy ? "Sending" : ask ? "Ask to join" : "Join"}
		</button>
	);
}
