// Parties and the mission queue, as the Play screen shows them: reading the
// API's answers, the six slots of the party bar, the mission picker's
// checkboxes and the lines the queue shows. No markup and no requests live
// here, so all of it can be tested on its own.

import type {
	FriendsAnswer,
	FriendsProblem,
	Party,
	PartyInvite,
	PartyLobbyPlaylist,
	PartyMember,
	PartyPending,
	PartyPlaylistId,
	PartyQueue,
	PartyQueueMatch,
	PartyQueueStage,
	PartyStatus,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistState,
	QueueSelection,
	ResolvedSelection,
	SteamFriend,
	SteamFriendStatus,
} from "@renown/game-data";
import {
	ANY_MISSION,
	PARTY_MAX_INVITES,
	PARTY_MAX_MEMBERS,
	QUEUE_MAX_ENTRIES,
} from "@renown/game-data";

/* ------------------------------------------------------------------------ */
/* Reading the API                                                           */
/* ------------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function strings(value: unknown): readonly string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function list<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const parsed = parse(item);
		return parsed === null ? [] : [parsed];
	});
}

function count(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: null;
}

const PLAYLIST_IDS: readonly PartyPlaylistId[] = [
	"missions",
	"expeditions",
	"blitz",
	"elite",
];
const STAGES: readonly PartyQueueStage[] = [
	"searching",
	"starting",
	"preparing",
	"ready",
];
const FRIEND_STATUSES: readonly SteamFriendStatus[] = [
	"in_tf2",
	"online",
	"away",
	"offline",
];
const PROBLEMS: readonly FriendsProblem[] = ["private", "unavailable", "off"];

function parseSelection(value: unknown): QueueSelection {
	if (!isRecord(value)) {
		return ANY_MISSION;
	}
	return {
		entryIds: strings(value.entryIds),
		pick: value.pick === "uncompleted" ? "uncompleted" : "chosen",
	};
}

function parseMember(value: unknown): PartyMember | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		away: value.away === true,
		cleared: strings(value.cleared),
		displayName: text(value.displayName) || "Mercenary",
		image: text(value.image),
		leader: value.leader === true,
		steamId,
		you: value.you === true,
	};
}

function parsePending(value: unknown): PartyPending | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) || "Mercenary",
		image: text(value.image),
		sentAt: text(value.sentAt) ?? "",
		steamId,
	};
}

function parseParty(value: unknown): Party | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const members = list(value.members, parseMember);
	if (!id || members.length === 0) {
		return null;
	}
	return {
		code: text(value.code) ?? "",
		id,
		members,
		pending: list(value.pending, parsePending),
		selection: parseSelection(value.selection),
	};
}

function parseInvite(value: unknown): PartyInvite | null {
	if (!(isRecord(value) && isRecord(value.from))) {
		return null;
	}
	const partyId = text(value.partyId);
	const steamId = text(value.from.steamId);
	if (!(partyId && steamId)) {
		return null;
	}
	return {
		from: {
			displayName: text(value.from.displayName) || "Mercenary",
			image: text(value.from.image),
			steamId,
		},
		members: count(value.members) ?? 1,
		partyId,
		sentAt: text(value.sentAt) ?? "",
	};
}

function parseMatch(value: unknown): PartyQueueMatch | null {
	if (!isRecord(value)) {
		return null;
	}
	const expiresAt = text(value.expiresAt);
	const serverId = text(value.serverId);
	if (!(expiresAt && serverId)) {
		return null;
	}
	return {
		connectAddress: text(value.connectAddress) || null,
		entryId: text(value.entryId) || null,
		expiresAt,
		label: text(value.label) ?? "",
		serverId,
	};
}

function parseQueue(value: unknown): PartyQueue | null {
	if (!isRecord(value)) {
		return null;
	}
	const stage = STAGES.find((candidate) => candidate === value.stage);
	if (!stage) {
		return null;
	}
	return {
		entryIds: strings(value.entryIds),
		etaSeconds: count(value.etaSeconds),
		joinedAt: text(value.joinedAt) ?? "",
		match: parseMatch(value.match),
		position: count(value.position) ?? 0,
		stage,
	};
}

function parseLobbyPlaylist(value: unknown): PartyLobbyPlaylist | null {
	if (!isRecord(value)) {
		return null;
	}
	const playlistId = PLAYLIST_IDS.find(
		(candidate) => candidate === value.playlistId
	);
	if (!playlistId) {
		return null;
	}
	const fleet =
		value.fleet === "idle" ||
		value.fleet === "starting" ||
		value.fleet === "busy"
			? value.fleet
			: "off";
	return {
		etaSeconds: count(value.etaSeconds),
		fleet,
		openSlots: count(value.openSlots) ?? 0,
		playlistId,
		queued: count(value.queued) ?? 0,
		servers: count(value.servers) ?? 0,
	};
}

/** A party answer, or null when it is not one (an older or broken API). */
export function parsePartyStatus(value: unknown): PartyStatus | null {
	if (!(isRecord(value) && isRecord(value.me))) {
		return null;
	}
	const steamId = text(value.me.steamId);
	if (!steamId || typeof value.open !== "boolean") {
		return null;
	}
	const lobby = isRecord(value.lobby) ? value.lobby : {};
	return {
		generatedAt: text(value.generatedAt) ?? new Date().toISOString(),
		invites: list(value.invites, parseInvite),
		lobby: {
			generatedAt: text(lobby.generatedAt) ?? "",
			playlists: list(lobby.playlists, parseLobbyPlaylist),
		},
		me: {
			cleared: strings(value.me.cleared),
			displayName: text(value.me.displayName) || "Mercenary",
			image: text(value.me.image),
			steamId,
		},
		open: value.open,
		party: parseParty(value.party),
		queue: parseQueue(value.queue),
	};
}

function parseFriend(value: unknown): SteamFriend | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: text(value.displayName) || "Steam friend",
		image: text(value.image),
		inParty: value.inParty === true,
		invited: value.invited === true,
		onRenown: value.onRenown === true,
		status:
			FRIEND_STATUSES.find((candidate) => candidate === value.status) ??
			"offline",
		steamId,
	};
}

/** A friends answer, or null when it is not one. */
export function parseFriendsAnswer(value: unknown): FriendsAnswer | null {
	if (!(isRecord(value) && Array.isArray(value.friends))) {
		return null;
	}
	return {
		friends: list(value.friends, parseFriend),
		more: count(value.more) ?? 0,
		problem: PROBLEMS.find((candidate) => candidate === value.problem) ?? null,
	};
}

/* ------------------------------------------------------------------------ */
/* The party                                                                 */
/* ------------------------------------------------------------------------ */

/** The members, with a player on their own as a party of one. */
export function partyMembers(status: PartyStatus): readonly PartyMember[] {
	if (status.party) {
		return status.party.members;
	}
	return [
		{
			away: false,
			cleared: status.me.cleared,
			displayName: status.me.displayName,
			image: status.me.image,
			leader: true,
			steamId: status.me.steamId,
			you: true,
		},
	];
}

/** True when this player decides for the party: its leader, or on their own. */
export function isPartyLeader(status: PartyStatus): boolean {
	return partyMembers(status).some((member) => member.you && member.leader);
}

export function partySelection(status: PartyStatus): QueueSelection {
	return status.party?.selection ?? ANY_MISSION;
}

/** Polling: fast while something is going on that others can change. */
export const PARTY_POLL_BUSY_MS = 4000;
export const PARTY_POLL_IDLE_MS = 15_000;

export function partyPollDelay(status: PartyStatus | null): number {
	if (!status) {
		return PARTY_POLL_IDLE_MS;
	}
	const busy =
		(status.party?.members.length ?? 1) > 1 ||
		(status.party?.pending.length ?? 0) > 0 ||
		status.invites.length > 0 ||
		status.queue !== null;
	return busy ? PARTY_POLL_BUSY_MS : PARTY_POLL_IDLE_MS;
}

export type PartySlot =
	| { kind: "member"; member: PartyMember }
	| { kind: "pending"; pending: PartyPending }
	| { kind: "empty"; index: number };

/**
 * The six places of the party bar: members, then invites not answered yet,
 * then empty places. `hiddenInvites` counts invites with no place left.
 */
export function partySlots(status: PartyStatus): {
	hiddenInvites: number;
	slots: readonly PartySlot[];
} {
	const slots: PartySlot[] = partyMembers(status)
		.slice(0, PARTY_MAX_MEMBERS)
		.map((member) => ({ kind: "member", member }));
	const pending = status.party?.pending ?? [];
	const room = Math.max(0, PARTY_MAX_MEMBERS - slots.length);
	for (const invite of pending.slice(0, room)) {
		slots.push({ kind: "pending", pending: invite });
	}
	while (slots.length < PARTY_MAX_MEMBERS) {
		slots.push({ index: slots.length, kind: "empty" });
	}
	return { hiddenInvites: Math.max(0, pending.length - room), slots };
}

/** True when no more mercs can be invited. */
export function partyFull(status: PartyStatus): boolean {
	const members = partyMembers(status).length;
	const pending = status.party?.pending.length ?? 0;
	return members >= PARTY_MAX_MEMBERS || pending >= PARTY_MAX_INVITES;
}

/** The invite link of a party, on this site. */
export function partyInviteUrl(code: string, origin: string): string {
	return `${origin}/play?party=${encodeURIComponent(code)}`;
}

const CODE_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

/** The party code of an invite link, from `location.search`, or null. */
export function partyCodeFromSearch(search: string): string | null {
	const code = new URLSearchParams(search).get("party")?.trim() ?? "";
	return CODE_PATTERN.test(code) ? code : null;
}

/** `location.search` without the party code, for `history.replaceState`. */
export function searchWithoutParty(search: string): string {
	const params = new URLSearchParams(search);
	params.delete("party");
	const rest = params.toString();
	return rest ? `?${rest}` : "";
}

/* ------------------------------------------------------------------------ */
/* Friends                                                                   */
/* ------------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------------ */
/* The mission picker                                                        */
/* ------------------------------------------------------------------------ */

export interface PickGroup {
	entries: readonly PlaylistEntry[];
	playlist: PlaylistDefinition;
}

/** Every entry of the current window of every playlist shown, by playlist. */
export function pickGroups(
	playlists: readonly PlaylistState[]
): readonly PickGroup[] {
	return playlists
		.filter((state) => state.current.entries.length > 0)
		.map((state) => ({
			entries: state.current.entries,
			playlist: state.playlist,
		}));
}

export function pickableIds(groups: readonly PickGroup[]): readonly string[] {
	return groups.flatMap((group) => group.entries.map((entry) => entry.id));
}

/** The entry with this id, from the groups on screen. */
export function findPickEntry(
	groups: readonly PickGroup[],
	entryId: string | null
): PlaylistEntry | null {
	if (!entryId) {
		return null;
	}
	for (const group of groups) {
		const entry = group.entries.find((candidate) => candidate.id === entryId);
		if (entry) {
			return entry;
		}
	}
	return null;
}

/**
 * The picked ids after a checkbox changed, in the order of `available`.
 * Ids that are not pickable any more (a past rotation) are dropped, and the
 * list never grows past QUEUE_MAX_ENTRIES.
 */
export function togglePicks(
	picked: readonly string[],
	available: readonly string[],
	ids: readonly string[],
	on: boolean
): readonly string[] {
	const next = new Set(picked.filter((id) => available.includes(id)));
	for (const id of ids) {
		if (!on) {
			next.delete(id);
		} else if (next.size < QUEUE_MAX_ENTRIES && available.includes(id)) {
			next.add(id);
		}
	}
	return available.filter((id) => next.has(id));
}

/** How a playlist's "all" box reads: every entry, some, or none picked. */
export function groupPickState(
	picked: readonly string[],
	group: PickGroup
): "all" | "none" | "some" {
	const ids = group.entries.map((entry) => entry.id);
	const on = ids.filter((id) => picked.includes(id)).length;
	if (on === 0) {
		return "none";
	}
	return on === ids.length ? "all" : "some";
}

/**
 * True for an entry the "only uncompleted" switch leaves out: one the queue
 * would look at, but every member has cleared.
 */
export function pickSkipped(
	entryId: string,
	selection: QueueSelection,
	resolved: ResolvedSelection,
	picked: readonly string[]
): boolean {
	if (selection.pick !== "uncompleted" || resolved.allCleared) {
		return false;
	}
	const candidate = picked.length === 0 || picked.includes(entryId);
	return candidate && !resolved.entryIds.includes(entryId);
}

/** The members who cleared this entry. */
export function clearedBy(
	entryId: string,
	members: readonly PartyMember[]
): readonly PartyMember[] {
	return members.filter((member) => member.cleared.includes(entryId));
}

function missions(total: number): string {
	return `${total} mission${total === 1 ? "" : "s"}`;
}

/**
 * What the queue will look for, in words, from `resolveSelection`:
 * "Queues 3 missions", "Any mission".
 */
export function queueSummary(
	selection: QueueSelection,
	resolved: ResolvedSelection,
	available: number
): { detail: string; title: string } {
	if (resolved.allCleared) {
		return {
			detail: "Everything here is cleared, so all of them are in",
			title:
				resolved.entryIds.length > 0
					? `Queues ${missions(resolved.entryIds.length)}`
					: "Any mission",
		};
	}
	if (resolved.entryIds.length === 0) {
		return {
			detail:
				available > 0
					? `Any of the ${missions(available)} in rotation`
					: "Any mission in rotation",
			title: "Any mission",
		};
	}
	return {
		detail:
			selection.pick === "uncompleted"
				? "Only missions someone in the party has not cleared"
				: "Any of the missions you picked",
		title: `Queues ${missions(resolved.entryIds.length)}`,
	};
}

/* ------------------------------------------------------------------------ */
/* The queue                                                                 */
/* ------------------------------------------------------------------------ */

/** "4:05" for a wait under an hour, "1:04:05" over it. */
export function formatWait(totalSeconds: number): string {
	const total = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
		: `${minutes}:${seconds}`;
}

function secondsBetween(fromIso: string, now: number): number {
	const from = Date.parse(fromIso);
	return Number.isNaN(from) ? 0 : Math.max(0, (now - from) / 1000);
}

/**
 * What the queue is doing, in words. `now` is the clock; `generatedAt` is
 * when the API answered, so a server's start time counts down between polls.
 */
export function queueStageLines(
	queue: PartyQueue,
	generatedAt: string,
	now: number,
	missionTitle: string | null
): { detail: string; title: string } {
	switch (queue.stage) {
		case "searching":
			return {
				detail:
					queue.position > 0
						? `Place ${queue.position} in line`
						: "Looking for a server with room",
				title: `Searching ${formatWait(secondsBetween(queue.joinedAt, now))}`,
			};
		case "starting": {
			if (queue.etaSeconds === null) {
				return { detail: "It is up soon", title: "Starting a server" };
			}
			const left = queue.etaSeconds - secondsBetween(generatedAt, now);
			return {
				detail:
					left > 1 ? `Up in about ${formatWait(left)}` : "Up any second now",
				title: "Starting a server",
			};
		}
		case "preparing":
			return {
				detail: missionTitle
					? `Loading ${missionTitle}. Your slots are held.`
					: "The server is loading the mission. Your slots are held.",
				title: "Preparing",
			};
		default: {
			const expires = queue.match
				? Date.parse(queue.match.expiresAt)
				: Number.NaN;
			return {
				detail: Number.isNaN(expires)
					? "Your slots are held"
					: `Slots held for ${formatWait((expires - now) / 1000)}`,
				title: missionTitle ? `Ready: ${missionTitle}` : "Ready",
			};
		}
	}
}

/**
 * One short sentence for screen readers when the stage changes. It leaves
 * out the clocks, so it is not read out again every second.
 */
export function queueAnnouncement(
	queue: PartyQueue,
	missionTitle: string | null
): string {
	switch (queue.stage) {
		case "searching":
			return queue.position > 0
				? `Searching. Place ${queue.position} in line.`
				: "Searching for a server.";
		case "starting":
			return "A server is starting for your party.";
		case "preparing":
			return missionTitle
				? `Preparing ${missionTitle}. Your slots are held.`
				: "Preparing the mission. Your slots are held.";
		default:
			return missionTitle
				? `Ready. ${missionTitle} is waiting. Press Join.`
				: "Ready. Press Join.";
	}
}

/** The four stages in order, for the row of lamps under the queue. */
export const QUEUE_STAGES: readonly { id: PartyQueueStage; label: string }[] = [
	{ id: "searching", label: "Search" },
	{ id: "starting", label: "Server" },
	{ id: "preparing", label: "Load" },
	{ id: "ready", label: "Join" },
];
