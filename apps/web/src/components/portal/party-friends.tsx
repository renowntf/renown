"use client";

// The friends list: Steam friends with a Renown account can be invited here.
// The others get the invite link through Steam chat. Friends on Renown come
// first, then the rest; inside each group the chosen sort (in TF2, online,
// away, offline like Steam's own list, the highest career level, the latest
// run together, or by name).
// Search and a sort dropdown, then filter chips with counts narrow it down;
// a chip shows only when it has someone to show. Each friend shows their career level and the runs you
// played together, from Renown's own records. Above the list: your party
// code and the box to join with one (party-codes.tsx).

import type {
	FriendsAnswer,
	PartyStatus,
	SteamFriend,
} from "@renown/game-data";
import { useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { LevelBadge } from "../level-badge";
import {
	FRIEND_FILTERS,
	FRIEND_STATUS_LABELS,
	type FriendFilter,
	type FriendSort,
	friendAction,
	friendFilterCounts,
	friendGroups,
	friendSorts,
	playedTogetherText,
	sortFriends,
} from "../party-view";
import { SkelBar, SkelFrame } from "../skeleton-bars";
import type { PartyState } from "../use-party";
import { PartyCodes } from "./party-codes";
import { FriendJoinButton } from "./party-friend-join";
import { Face, PartySheet, SheetHead } from "./party-parts";
import { TfDropdown } from "./tf-dropdown";

/** Filters the list's own headings already make. */
const GROUP_FILTERS: ReadonlySet<FriendFilter> = new Set([
	"not-on-renown",
	"on-renown",
]);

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

function FriendRow({
	friend,
	now,
	party,
	status,
}: {
	friend: SteamFriend;
	now: number;
	party: PartyState;
	status: PartyStatus;
}) {
	const zone = useTimeZone();
	const together = playedTogetherText(friend, now, zone);
	return (
		<li className={`pt-friend is-${friend.status.replace("_", "-")}`}>
			<span className="pt-friend__face">
				<Face image={friend.image} name={friend.displayName} size={40} />
				{friend.level ? (
					<LevelBadge
						className="pt-friend__level"
						label={`Career level ${friend.level}`}
						level={friend.level}
						size="xs"
					/>
				) : null}
			</span>
			<span className="pt-friend__name">
				<b>{friend.displayName}</b>
				<small>{FRIEND_STATUS_LABELS[friend.status]}</small>
				{together ? (
					<small className="pt-friend__runs">{together}</small>
				) : null}
			</span>
			<span className="pt-friend__actions">
				<FriendJoinButton friend={friend} party={party} status={status} />
				<FriendButton friend={friend} party={party} status={status} />
			</span>
		</li>
	);
}

/** One group of the list, under its name and count. */
function FriendGroup({
	friends,
	group,
	label,
	now,
	party,
	status,
}: {
	friends: readonly SteamFriend[];
	/** "renown" can be invited and leads; "rest" only gets the link. */
	group: "renown" | "rest";
	label: string;
	now: number;
	party: PartyState;
	status: PartyStatus;
}) {
	if (friends.length === 0) {
		return null;
	}
	return (
		<section aria-label={label} className="pt-friend-group" data-group={group}>
			<h3>
				{label}
				<i>{friends.length}</i>
			</h3>
			<ul className="pt-friend-list">
				{friends.map((friend) => (
					<FriendRow
						friend={friend}
						key={friend.steamId}
						now={now}
						party={party}
						status={status}
					/>
				))}
			</ul>
		</section>
	);
}

/** Why there is no friends list to show, and a way to ask again. The private
 * server's picker shows it too. */
export function FriendsTrouble({
	onRetry,
	problem,
}: {
	onRetry: () => void;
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
				onClick={onRetry}
				type="button"
			>
				Try again
			</button>
		</div>
	);
}

/** The list's shape while Steam answers. */
export function FriendsWait() {
	return (
		<SkelFrame className="pt-friend-list" label="Asking Steam for your friends">
			{["58%", "44%", "51%"].map((width) => (
				<span className="pt-friend" key={width}>
					<SkelBar height={40} round width="40px" />
					<SkelBar height={18} width={width} />
				</span>
			))}
		</SkelFrame>
	);
}

/** Search, sort, filter chips and the two groups of the list. */
function FriendsFinder({
	answer,
	party,
	status,
}: {
	answer: FriendsAnswer;
	party: PartyState;
	status: PartyStatus;
}) {
	const all = answer.friends;
	const [query, setQuery] = useState("");
	const [sorted, setSort] = useState<FriendSort>("online");
	const [chosen, setChosen] = useState<FriendFilter>("all");
	// The moment the list was drawn, for "last 2 days ago".
	const [now] = useState(() => Date.now());
	const sorts = friendSorts(all);
	// A sort that lost its data on a reload goes back to the default.
	const sort = sorts.some((entry) => entry.id === sorted) ? sorted : "online";
	const counts = friendFilterCounts(all);
	// A chip that lost its last friend on a reload goes back to everyone.
	const filter = counts[chosen] > 0 ? chosen : "all";
	// On Renown or not is already the list's two headings, so no chip says it.
	const chips = FRIEND_FILTERS.filter(
		(chip) => counts[chip.id] > 0 && !GROUP_FILTERS.has(chip.id)
	);
	const friends = sortFriends(all, query, { filter, sort });
	const groups = friendGroups(friends);
	let emptyNote = "No Steam friends to show.";
	if (query.trim()) {
		emptyNote =
			filter === "all"
				? "No friend by that name."
				: "No friend by that name with this filter.";
	}

	return (
		<>
			<h3 className="pt-friends__title">
				Steam friends<i>{all.length}</i>
			</h3>
			<div className="pt-find">
				<label className="pt-search">
					<span className="sr-only">Search friends</span>
					<input
						autoComplete="off"
						className="rn-input"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Search friends"
						type="search"
						value={query}
					/>
				</label>
				<TfDropdown
					className="pt-sort"
					label="Sort by"
					onChange={setSort}
					options={sorts.map((entry) => ({
						label: entry.label,
						value: entry.id,
					}))}
					size="sm"
					value={sort}
				/>
			</div>
			{chips.length > 1 ? (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of chips
				<div
					aria-label="Show friends"
					className="rn-picks pt-chips"
					role="group"
				>
					{chips.map((chip) => (
						<button
							aria-pressed={filter === chip.id}
							className={filter === chip.id ? "is-on" : ""}
							key={chip.id}
							onClick={() => setChosen(chip.id)}
							type="button"
						>
							{chip.label}
							<i>{counts[chip.id]}</i>
						</button>
					))}
				</div>
			) : null}
			{friends.length > 0 ? (
				<div className="pt-friend-groups">
					<FriendGroup
						friends={groups.onRenown}
						group="renown"
						label="On Renown"
						now={now}
						party={party}
						status={status}
					/>
					<FriendGroup
						friends={groups.rest}
						group="rest"
						label="Not on Renown yet"
						now={now}
						party={party}
						status={status}
					/>
				</div>
			) : (
				<div className="pt-none pt-quiet">
					<p>{emptyNote}</p>
					{query.trim() && filter !== "all" ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={() => setChosen("all")}
							type="button"
						>
							Search all friends
						</button>
					) : null}
				</div>
			)}
			{answer.more > 0 ? (
				<p className="pt-quiet">
					Steam listed {answer.more} more friend
					{answer.more === 1 ? "" : "s"}. Send them the invite link.
				</p>
			) : null}
		</>
	);
}

export function PartyFriends({
	party,
	status,
}: {
	party: PartyState;
	status: PartyStatus;
}) {
	const { answer, status: loadStatus } = party.friends;
	const joining = party.panel === "join";
	let problem: "error" | "off" | "private" | "unavailable" | null =
		answer?.problem ?? null;
	if (!answer && loadStatus === "error") {
		problem = "error";
	}

	return (
		<PartySheet
			className="pt-friends"
			label={joining ? "Join a party" : "Invite friends"}
			onClose={() => party.openPanel(null)}
		>
			<SheetHead label="Party" onClose={() => party.openPanel(null)}>
				{joining ? "Join a party" : "Invite friends"}
			</SheetHead>

			<PartyCodes
				focusJoin={party.panel === "join"}
				party={party}
				status={status}
			/>

			{problem ? (
				<FriendsTrouble onRetry={party.friends.reload} problem={problem} />
			) : null}

			{answer && !answer.problem ? (
				<FriendsFinder answer={answer} party={party} status={status} />
			) : null}

			{!answer && loadStatus !== "error" ? <FriendsWait /> : null}
		</PartySheet>
	);
}
