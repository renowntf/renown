// Parties and the mission queue: what the API answers on /api/renown/party
// and /api/renown/friends, and the rules both the API and the portal apply to
// a party's choice of missions. This file stands on its own, so the portal
// and the API can each use it without the rest of the game data.

/** A full MvM team. */
export const PARTY_MAX_MEMBERS = 6;
/** Invites a party can have out at one time. */
export const PARTY_MAX_INVITES = 12;
/** Missions one queue request can name. */
export const QUEUE_MAX_ENTRIES = 32;

/** The playlists a mission can be queued on. Matches `PlaylistId`. */
export type PartyPlaylistId = "missions" | "expeditions" | "blitz" | "elite";

/**
 * How the queue reads the missions a party picked.
 * - `chosen`: any of the picked missions. Nothing picked means any mission.
 * - `uncompleted`: of the picked missions (or of all of them when nothing is
 *   picked), those a member of the party has not cleared yet.
 */
export type QueuePick = "chosen" | "uncompleted";

export interface QueueSelection {
	/** Playlist entry ids, for example `missions:mvm_decoy_advanced.pop`. */
	entryIds: readonly string[];
	pick: QueuePick;
}

export const ANY_MISSION: QueueSelection = { entryIds: [], pick: "chosen" };

export interface PartyMember {
	/** True when the member's browser has not asked for a while. */
	away: boolean;
	/** Entries of the current schedule this member has cleared. */
	cleared: readonly string[];
	displayName: string;
	image: string | null;
	leader: boolean;
	steamId: string;
	you: boolean;
}

/** An invite the party sent that is not answered yet. */
export interface PartyPending {
	displayName: string;
	image: string | null;
	sentAt: string;
	steamId: string;
}

export interface Party {
	/** The code of the invite link: /play?party=CODE. */
	code: string;
	id: string;
	members: readonly PartyMember[];
	pending: readonly PartyPending[];
	selection: QueueSelection;
}

/** An invite to someone else's party, as the invited player sees it. */
export interface PartyInvite {
	from: { displayName: string; image: string | null; steamId: string };
	members: number;
	partyId: string;
	sentAt: string;
}

/**
 * What the queue is doing for a party.
 * - `searching`: waiting for a server with room that runs a wanted mission.
 * - `starting`: a server is being started.
 * - `preparing`: slots are held and the server is loading the mission.
 * - `ready`: slots are held and the party can join now.
 */
export type PartyQueueStage = "searching" | "starting" | "preparing" | "ready";

export interface PartyQueueMatch {
	/** Null while the server is still loading the mission. */
	connectAddress: string | null;
	/** The entry the server runs or is loading, when the queue knows it. */
	entryId: string | null;
	/** After this time the slots go to the next party in the queue. */
	expiresAt: string;
	label: string;
	serverId: string;
}

export interface PartyQueue {
	/** The entries the queue looks for. Empty means any mission. */
	entryIds: readonly string[];
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	joinedAt: string;
	match: PartyQueueMatch | null;
	/** The party's place in the queue, starting at 1. 0 once it has slots. */
	position: number;
	stage: PartyQueueStage;
}

export interface PartyLobbyPlaylist {
	etaSeconds: number | null;
	fleet: "off" | "idle" | "starting" | "busy";
	openSlots: number;
	playlistId: PartyPlaylistId;
	queued: number;
	servers: number;
}

/** The answer of every party endpoint. */
export interface PartyStatus {
	generatedAt: string;
	/** Invites to other parties that wait for this player's answer. */
	invites: readonly PartyInvite[];
	lobby: { generatedAt: string; playlists: readonly PartyLobbyPlaylist[] };
	me: {
		cleared: readonly string[];
		displayName: string;
		image: string | null;
		steamId: string;
	};
	/** False before the servers open: a party can form but not queue. */
	open: boolean;
	/** Null for a player who is on their own and has not picked anything. */
	party: Party | null;
	queue: PartyQueue | null;
}

export type SteamFriendStatus = "offline" | "online" | "away" | "in_tf2";

export interface SteamFriend {
	displayName: string;
	image: string | null;
	/** True when this friend is in the player's party. */
	inParty: boolean;
	/** True when the party already invited this friend. */
	invited: boolean;
	/** True when the friend has a Renown account and can be invited here. */
	onRenown: boolean;
	status: SteamFriendStatus;
	steamId: string;
}

/**
 * Why the friends list is empty:
 * - `private`: the player's Steam friends list is not public.
 * - `unavailable`: Steam did not answer.
 * - `off`: this deployment has no Steam Web API key.
 */
export type FriendsProblem = "private" | "unavailable" | "off";

export interface FriendsAnswer {
	friends: readonly SteamFriend[];
	/** Friends Steam listed beyond the ones in `friends`. */
	more: number;
	problem: FriendsProblem | null;
}

/**
 * The name a game server reports for a mission: its popfile with every
 * character but letters, digits, `_` and `-` turned into `-`. The plugin
 * does the same in SanitizeRunIdentifier.
 */
export function missionKey(popfile: string): string {
	return popfile.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

/** The playlist an entry id belongs to, or undefined for a malformed id. */
export function entryPlaylistId(entryId: string): PartyPlaylistId | undefined {
	const playlistId = entryId.slice(0, Math.max(0, entryId.indexOf(":")));
	return playlistId === "missions" ||
		playlistId === "expeditions" ||
		playlistId === "blitz" ||
		playlistId === "elite"
		? playlistId
		: undefined;
}

export interface ResolvedSelection {
	/**
	 * True when `uncompleted` was asked for and every candidate is cleared by
	 * every member: the queue then takes all of them again.
	 */
	allCleared: boolean;
	/**
	 * The entries to queue for, best first. Empty means any mission of
	 * `playlistIds`.
	 */
	entryIds: readonly string[];
	/** The playlists the queue waits on, in the order of `available`. */
	playlistIds: readonly PartyPlaylistId[];
}

/**
 * Turns a party's choice into what the queue looks for.
 *
 * `available` is every entry that can be queued now, in display order.
 * `clearedByMember` has, for each member, the entries that member cleared.
 * With `uncompleted`, an entry stays when at least one member still needs it,
 * and entries more members need come first.
 */
export function resolveSelection(
	selection: QueueSelection,
	available: readonly string[],
	clearedByMember: readonly (readonly string[])[]
): ResolvedSelection {
	const picked = available.filter((id) => selection.entryIds.includes(id));
	const candidates = picked.length > 0 ? picked : [...available];
	let entryIds: readonly string[] = picked;
	let allCleared = false;
	if (selection.pick === "uncompleted") {
		const needs = (id: string) =>
			clearedByMember.filter((cleared) => !cleared.includes(id)).length;
		const open = candidates
			.map((id, index) => ({ id, index, needs: needs(id) }))
			.filter((entry) => entry.needs > 0)
			.sort((a, b) => b.needs - a.needs || a.index - b.index)
			.map((entry) => entry.id);
		allCleared = open.length === 0;
		entryIds = allCleared ? picked : open;
	}
	const wanted = entryIds.length > 0 ? entryIds : available;
	const playlistIds: PartyPlaylistId[] = [];
	for (const id of wanted) {
		const playlistId = entryPlaylistId(id);
		if (playlistId && !playlistIds.includes(playlistId)) {
			playlistIds.push(playlistId);
		}
	}
	return { allCleared, entryIds, playlistIds };
}
