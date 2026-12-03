"use client";

// The friends list: Steam friends with a Renown account can be invited here.
// The others get the invite link through Steam chat. Friends in TF2 come
// first, then online, away and offline, like Steam's own list.

import type { PartyStatus, SteamFriend } from "@renown/game-data";
import { useState } from "react";

import {
	FRIEND_STATUS_LABELS,
	friendAction,
	partyInviteUrl,
	sortFriends,
} from "../party-view";
import type { PartyState } from "../use-party";
import { FriendJoinButton } from "./party-friend-join";
import { Face, PartySheet, SheetHead } from "./party-parts";

function FriendButton({
	friend,
	party,
	status,
}: {
	friend: SteamFriend;
	party: PartyState;
	status: PartyStatus;
}) {
	const action = friendAction(friend, status);
	if (action === "in-party") {
		return <span className="rn-tag rn-tag--paper">In party</span>;
	}
	if (action === "invited") {
		return <span className="rn-tag">Invited</span>;
	}
	if (action === "link") {
		return (
			<button
				className="rn-btn rn-btn--sm"
				disabled={party.busy("create")}
				onClick={() => void party.sendLink(friend.steamId)}
				title="Not on Renown yet. Copies the invite link and opens a Steam chat"
				type="button"
			>
				Send link
			</button>
		);
	}
	// Their matchmaking settings drop every invite (they would never see it).
	if (friend.takesInvites === false) {
		return (
			<span className="rn-tag" title="This friend ignores party invites">
				Not taking invites
			</span>
		);
	}
	const busy = party.busy(`invite:${friend.steamId}`);
	return (
		<button
			className="rn-btn rn-btn--sm rn-btn--go"
			disabled={action === "full" || busy}
			onClick={() => void party.invite(friend.steamId, friend.displayName)}
			title={action === "full" ? "The party is full" : undefined}
			type="button"
		>
			{busy ? "Sending" : "Invite"}
		</button>
	);
}

function Problem({
	party,
	problem,
}: {
	party: PartyState;
	problem: "error" | "off" | "private" | "unavailable";
}) {
	if (problem === "private") {
		return (
			<div className="pt-problem" role="note">
				<b>Your Steam friends list is private</b>
				<p>
					In Steam: Profile, Edit Profile, Privacy Settings, set Friends List to
					Public.
				</p>
			</div>
		);
	}
	if (problem === "off") {
		return (
			<div className="pt-problem" role="note">
				<b>No friends list here</b>
			</div>
		);
	}
	return (
		<div className="pt-problem" role="note">
			<b>
				{problem === "unavailable"
					? "Steam did not answer"
					: "Could not load your friends"}
			</b>
			<button
				className="rn-btn rn-btn--sm"
				onClick={party.friends.reload}
				type="button"
			>
				Try again
			</button>
		</div>
	);
}

export function PartyFriends({
	party,
	status,
}: {
	party: PartyState;
	status: PartyStatus;
}) {
	const [query, setQuery] = useState("");
	const { answer, status: loadStatus } = party.friends;
	const friends = answer ? sortFriends(answer.friends, query) : [];
	const link = status.party?.code
		? partyInviteUrl(status.party.code, window.location.origin)
		: null;
	let problem: "error" | "off" | "private" | "unavailable" | null =
		answer?.problem ?? null;
	if (!answer && loadStatus === "error") {
		problem = "error";
	}

	return (
		<PartySheet
			className="pt-friends"
			label="Invite friends"
			onClose={() => party.openPanel(null)}
		>
			<SheetHead label="Steam friends" onClose={() => party.openPanel(null)}>
				Invite friends
			</SheetHead>

			<div className="pt-link">
				<label htmlFor="pt-link-input">Invite link</label>
				<div>
					<input
						className="rn-input"
						id="pt-link-input"
						onFocus={(event) => event.currentTarget.select()}
						placeholder="Made when you copy it"
						readOnly
						value={link ?? ""}
					/>
					<button
						className="rn-btn rn-btn--sm"
						disabled={party.busy("create")}
						onClick={() => void party.copyInviteLink()}
						type="button"
					>
						Copy invite link
					</button>
				</div>
			</div>

			{problem ? <Problem party={party} problem={problem} /> : null}

			{answer && !answer.problem ? (
				<>
					<label className="pt-search">
						<span>Search friends</span>
						<input
							autoComplete="off"
							className="rn-input"
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Name"
							type="search"
							value={query}
						/>
					</label>
					{friends.length > 0 ? (
						<ul aria-label="Steam friends" className="pt-friend-list">
							{friends.map((friend) => (
								<li
									className={`pt-friend is-${friend.status.replace("_", "-")}`}
									key={friend.steamId}
								>
									<Face
										image={friend.image}
										name={friend.displayName}
										size={40}
									/>
									<span className="pt-friend__name">
										<b>{friend.displayName}</b>
										<small>
											{FRIEND_STATUS_LABELS[friend.status]}
											{friend.onRenown ? "" : " · Not on Renown yet"}
										</small>
									</span>
									<span className="pt-friend__actions">
										<FriendJoinButton
											friend={friend}
											party={party}
											status={status}
										/>
										<FriendButton
											friend={friend}
											party={party}
											status={status}
										/>
									</span>
								</li>
							))}
						</ul>
					) : (
						<p className="pt-quiet">
							{query.trim()
								? "No friend by that name."
								: "No Steam friends to show."}
						</p>
					)}
					{answer.more > 0 ? (
						<p className="pt-quiet">
							Steam listed {answer.more} more friend
							{answer.more === 1 ? "" : "s"}. Send them the invite link.
						</p>
					) : null}
				</>
			) : null}

			{!answer && loadStatus !== "error" ? (
				<p aria-live="polite" className="pt-quiet" role="status">
					Asking Steam for your friends
				</p>
			) : null}
		</PartySheet>
	);
}
