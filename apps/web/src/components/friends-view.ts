// The Steam friends panel: the order friends are listed in, its sorts and
// filter chips, the words for their status and the runs played together, and
// what the panel offers for each one. Level and runs together come from
// Renown's own records (the API's friend-history.ts), never from guesses: a
// sort or chip with nothing behind it is not offered.

import type {
	PartyStatus,
	SteamFriend,
	SteamFriendStatus,
} from "@renown/game-data";

import { partyFull, partyMembers } from "./party-roster";
import { timeAgo } from "./timer-words";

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

/** How the list is ordered inside each group. */
export type FriendSort = "level" | "name" | "online" | "recent";

export const FRIEND_SORTS: readonly { id: FriendSort; label: string }[] = [
	{ id: "online", label: "Online" },
	{ id: "level", label: "Level" },
	{ id: "recent", label: "Recently played" },
	{ id: "name", label: "Name" },
];

function playedWith(friend: SteamFriend): boolean {
	return (friend.playedTogether ?? 0) > 0;
}

function hasLevel(friend: SteamFriend): boolean {
	return (friend.level ?? 0) > 0;
}

/** The sorts worth offering: Level only once a friend has a career level,
 * Recently played only once a run was shared. */
export function friendSorts(
	friends: readonly SteamFriend[]
): readonly { id: FriendSort; label: string }[] {
	const anyRuns = friends.some(playedWith);
	const anyLevel = friends.some(hasLevel);
	return FRIEND_SORTS.filter(
		(entry) =>
			(entry.id !== "recent" || anyRuns) && (entry.id !== "level" || anyLevel)
	);
}

/** One filter chip of the friends panel. `all` shows everyone. */
export type FriendFilter =
	| "all"
	| "in-party"
	| "in-tf2"
	| "not-on-renown"
	| "on-renown"
	| "online"
	| "played-together";

const FILTER_TESTS: Readonly<
	Record<FriendFilter, (friend: SteamFriend) => boolean>
> = {
	all: () => true,
	"in-party": (friend) => friend.inParty || Boolean(friend.party),
	"in-tf2": (friend) => friend.status === "in_tf2",
	"not-on-renown": (friend) => !friend.onRenown,
	"on-renown": (friend) => friend.onRenown,
	online: (friend) => friend.status !== "offline",
	"played-together": playedWith,
};

export const FRIEND_FILTERS: readonly { id: FriendFilter; label: string }[] = [
	{ id: "all", label: "All" },
	{ id: "on-renown", label: "On Renown" },
	{ id: "not-on-renown", label: "Not on Renown" },
	{ id: "online", label: "Online now" },
	{ id: "in-tf2", label: "In TF2" },
	{ id: "in-party", label: "In a party" },
	{ id: "played-together", label: "Played together" },
];

/** How many friends each chip would show, before the search. */
export function friendFilterCounts(
	friends: readonly SteamFriend[]
): Readonly<Record<FriendFilter, number>> {
	const counts = {} as Record<FriendFilter, number>;
	for (const { id } of FRIEND_FILTERS) {
		counts[id] = friends.filter(FILTER_TESTS[id]).length;
	}
	return counts;
}

/** Newest run together first; friends with none after. */
function byRecent(a: SteamFriend, b: SteamFriend): number {
	const at = (friend: SteamFriend) =>
		friend.lastPlayedAt ? Date.parse(friend.lastPlayedAt) : 0;
	return at(b) - at(a);
}

/** Highest career level first; friends with none after. */
function byLevel(a: SteamFriend, b: SteamFriend): number {
	return (b.level ?? 0) - (a.level ?? 0);
}

function byName(a: SteamFriend, b: SteamFriend): number {
	return a.displayName.localeCompare(b.displayName, undefined, {
		sensitivity: "base",
	});
}

/**
 * Friends matching the search and the filter. Friends on Renown come first,
 * then the rest. Inside each group: in TF2, online, away, offline, then by
 * name (`online`, the default); the highest career level first, then by
 * name (`level`); the latest run together first, then as `online`
 * (`recent`); or by name alone (`name`).
 */
export function sortFriends(
	friends: readonly SteamFriend[],
	query: string,
	{
		filter = "all",
		sort = "online",
	}: { filter?: FriendFilter; sort?: FriendSort } = {}
): readonly SteamFriend[] {
	const needle = query.trim().toLowerCase();
	const test = FILTER_TESTS[filter];
	return friends
		.filter(
			(friend) =>
				test(friend) &&
				(!needle || friend.displayName.toLowerCase().includes(needle))
		)
		.sort(
			(a, b) =>
				Number(b.onRenown) - Number(a.onRenown) ||
				(sort === "recent" ? byRecent(a, b) : 0) ||
				(sort === "level" ? byLevel(a, b) : 0) ||
				(sort === "name" || sort === "level"
					? 0
					: FRIEND_ORDER[a.status] - FRIEND_ORDER[b.status]) ||
				byName(a, b)
		);
}

/** A sorted list cut into its two groups, keeping the order. */
export function friendGroups(sorted: readonly SteamFriend[]): {
	onRenown: readonly SteamFriend[];
	rest: readonly SteamFriend[];
} {
	return {
		onRenown: sorted.filter((friend) => friend.onRenown),
		rest: sorted.filter((friend) => !friend.onRenown),
	};
}

/** "3 runs together, last 2 days ago", or null with none. */
export function playedTogetherText(
	friend: SteamFriend,
	now: number,
	zone: string
): string | null {
	const runs = friend.playedTogether ?? 0;
	if (runs === 0) {
		return null;
	}
	const together = `${runs} run${runs === 1 ? "" : "s"} together`;
	if (!friend.lastPlayedAt) {
		return together;
	}
	// "Just now" and "Yesterday" read on inside the line; a date keeps its case.
	const when = timeAgo(friend.lastPlayedAt, now, zone);
	return `${together}, last ${when.charAt(0).toLowerCase()}${when.slice(1)}`;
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
