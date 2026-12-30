// Parties and the mission queue: what the API answers on /api/renown/party
// and /api/renown/friends, and the rules both the API and the portal apply to
// a party's choice of missions. This file stands on its own, so the portal
// and the API can each use it without the rest of the game data.

import type { QueueConduct } from "./conduct";
import type { PartyInviteMode } from "./matchmaking-settings";
import type { PartyCapacity } from "./party-size";
import { isPlaylistId, type PlaylistId } from "./playlist-ids";

/** A stock MvM team: what every match holds without Big Squad. */
export const STOCK_TEAM_SIZE = 6;
/** The team of a match that runs the Big Squad modifier. */
export const BIG_SQUAD_TEAM_SIZE = 10;
/** The modifier that opens a match to 7 to 10 mercs. Matches `ModifierId`. */
export const BIG_SQUAD_MODIFIER = "big_squad";
/**
 * The most mercs a party can hold: the biggest team of any playlist, a
 * drop-in Expedition server's 32 (EXPEDITION_LIMITS.maxMercs). A party of
 * more than STOCK_TEAM_SIZE fits a window that runs Big Squad (up to 10) or
 * a drop-in playlist; party-size.ts holds each party to what it queues for.
 */
export const PARTY_MAX_MEMBERS = 32;
/** Invites a party can have out at one time. */
export const PARTY_MAX_INVITES = 12;
// The most missions one queue request can name is QUEUE_MAX_ENTRIES of
// party-queue-rules.ts, built from the playlists.

/** The playlists a mission can be queued on: every playlist. */
export type PartyPlaylistId = PlaylistId;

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
	/**
	 * False keeps the party out of runs already in progress (a seat a merc
	 * left mid-run). Missing means true, the default.
	 */
	joinInProgress?: boolean;
	pick: QueuePick;
}

export const ANY_MISSION: QueueSelection = { entryIds: [], pick: "chosen" };

export interface PartyMember {
	/**
	 * When this member's game client joined the server the queue sent the
	 * party to (ISO 8601, UTC), for as long as that mission lasts. Null while
	 * they have not arrived, and again once the party leaves the queue or is
	 * matched again, the member leaves the party or the server, or the
	 * mission ends. Only members of the same party see it.
	 */
	arrivedAt: string | null;
	/** True when the member's browser has not asked for a while. */
	away: boolean;
	/** Entries of the current schedule this member has cleared in its round. */
	cleared: readonly string[];
	displayName: string;
	image: string | null;
	leader: boolean;
	/**
	 * The member's own ping limit in ms (matchmaking-settings.ts), null when
	 * they use the default. Shown to the party only; missing from an older API.
	 */
	pingLimit?: number | null;
	/**
	 * The member's live ping per matchmaking region in ms (a ServerRegionId
	 * of regions.ts), as their browser measured it lately. Null for a region
	 * that did not answer. Shown to the party only; missing when unknown.
	 */
	pings?: Readonly<Record<string, number | null>> | null;
	/**
	 * The TF2 class the merc will play (`scout` ... `spy`), for the squad
	 * lineup's model: the class they picked on the site or the one they played
	 * last on a Renown server, whichever is newer. Null when neither is known,
	 * and missing from an API older than the field.
	 */
	playerClass?: string | null;
	/**
	 * True while this member holds a place in the queue. A member can leave
	 * the queue alone while the rest of the party stays in line. Missing from
	 * an older API.
	 */
	queued?: boolean;
	/**
	 * True when this member is ready for the party to queue. The leader always
	 * is; everyone else says so for each match. Missing from an older API.
	 */
	ready?: boolean;
	steamId: string;
	/**
	 * Entries this member suggests to the leader (party-lead.ts), at most
	 * PARTY_MAX_WANTS. Missing from an API older than suggestions.
	 */
	wants?: readonly string[];
	you: boolean;
}

/**
 * Why the party has a new leader:
 * - `away`: the leader did nothing on the site for LEADER_IDLE_MS while the
 *   party was not in the queue, so the lead passed to a member who is here.
 * - `left`: the leader left or dropped out of the party.
 * - `promoted`: the leader made another member the leader.
 */
export type PartyHandoverReason = "away" | "left" | "promoted";

/** The last change of leader, shown to the party for a short while. */
export interface PartyHandover {
	at: string;
	from: { displayName: string; steamId: string };
	reason: PartyHandoverReason;
	to: { displayName: string; steamId: string };
}

/** An invite the party sent that is not answered yet. */
export interface PartyPending {
	displayName: string;
	image: string | null;
	sentAt: string;
	steamId: string;
	/** You sent this invite, so you may take it back. Missing on a join
	 * request and from an older API. */
	yours?: boolean;
}

export interface Party {
	/** The code of the invite link: /play?party=CODE. */
	code: string;
	/**
	 * The last change of leader while it is news (HANDOVER_NOTICE_MS).
	 * Null or missing otherwise.
	 */
	handover?: PartyHandover | null;
	id: string;
	/**
	 * How friends get in from the friends list: the leader's setting
	 * (matchmaking-settings.ts). Missing from an older API.
	 */
	inviteMode?: PartyInviteMode;
	members: readonly PartyMember[];
	pending: readonly PartyPending[];
	/**
	 * Friends who asked to join while the mode is `request`, oldest first.
	 * The leader accepts or declines them. Missing from an older API.
	 */
	requests?: readonly PartyPending[];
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
	/**
	 * Set when the seat is in a run already in progress: the wave in play
	 * and the run's waves (0 when endless). Missing from an older API.
	 */
	inProgress?: { wave: number; waves: number } | null;
	label: string;
	/** The data centre the server runs in, an Alchemy location id such as
	 * "nbg1" or "sin". Null or missing when the API does not know it. */
	location?: string | null;
	/** An HTTPS URL on the game host itself that answers 204, for an exact
	 * ping. Null or missing: the site pings the location's metro instead. */
	pingUrl?: string | null;
	serverId: string;
}

export interface PartyQueue {
	/** The entries the queue looks for. Empty means any mission. */
	entryIds: readonly string[];
	/** Seconds until a starting server should be up; null when unknown. */
	etaSeconds: number | null;
	joinedAt: string;
	match: PartyQueueMatch | null;
	/**
	 * Set while the queue searches and no region is inside every member's
	 * ping limit: who to ask ("No region is inside everyone's ping limit:
	 * Example Heavy 350, you 80"). Missing from an older API.
	 */
	pingBlock?: string | null;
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

/**
 * The way back to the team a player just played a run with. When a run ends,
 * the server holds a slot for every merc of it for a few minutes, through the
 * map change, a crash or a trip to the website. Only that merc can take it.
 */
export interface PartyRejoin {
	connectAddress: string;
	/** The entry the server runs, when the schedule knows it. */
	entryId: string | null;
	/** After this time the slot is open to anyone. */
	expiresAt: string;
	label: string;
	/** The data centre the server runs in, as on PartyQueueMatch. */
	location?: string | null;
	mapId: string;
	/** As on PartyQueueMatch. */
	pingUrl?: string | null;
	playlistId: PartyPlaylistId;
	serverId: string;
}

/** The answer of every party endpoint. */
export interface PartyStatus {
	/**
	 * The most mercs the party can hold now: the team of what it queues for
	 * (party-size.ts). Invites and joins past it are refused. Missing from an
	 * older API.
	 */
	capacity?: PartyCapacity;
	/**
	 * The player's standing with the queue (conduct.ts): a warning or a
	 * cooldown. Missing from an older API.
	 */
	conduct?: QueueConduct | null;
	generatedAt: string;
	/** Invites to other parties that wait for this player's answer. */
	invites: readonly PartyInvite[];
	lobby: { generatedAt: string; playlists: readonly PartyLobbyPlaylist[] };
	me: {
		/** Entries this player cleared in their current round (rotation-clears.ts). */
		cleared: readonly string[];
		/**
		 * Entries this player cleared in an earlier round but not in this one:
		 * open again, with the mark of the earlier clear. Absent from an older API.
		 */
		clearedBefore?: readonly string[];
		displayName: string;
		image: string | null;
		/** As on `PartyMember`: the class this player will play. */
		playerClass?: string | null;
		steamId: string;
	};
	/** False before the servers open: a party can form but not queue. */
	open: boolean;
	/** Null for a player who is on their own and has not picked anything. */
	party: Party | null;
	queue: PartyQueue | null;
	/**
	 * Set while a server holds a slot for this player because they played
	 * its last run and are not on it. Missing from an older API.
	 */
	rejoin?: PartyRejoin | null;
	/**
	 * Why nobody can start the queue yet: who of the party is in a wave on a
	 * Renown server. Missing from an older API.
	 */
	waveBlock?: string | null;
}

export type SteamFriendStatus = "offline" | "online" | "away" | "in_tf2";

export interface SteamFriend {
	displayName: string;
	image: string | null;
	/** True when this friend is in the player's party. */
	inParty: boolean;
	/** True when the party already invited this friend. */
	invited: boolean;
	/** When the latest run this friend played with the player was reported
	 * (ISO), null with none. Missing from an older API. */
	lastPlayedAt?: string | null;
	/** Career level from the friend's latest game server report, null when
	 * no game server has reported them. Missing from an older API. */
	level?: number | null;
	/** True when the friend has a Renown account and can be invited here. */
	onRenown: boolean;
	/**
	 * The party the friend is in, if any: its size and how its leader lets
	 * friends in (POST /api/renown/party/join with `friend`). Missing from
	 * an older API.
	 */
	party?: FriendParty | null;
	/** Runs this friend played with the player, among the player's latest
	 * runs on Renown game servers. Missing from an older API. */
	playedTogether?: number;
	status: SteamFriendStatus;
	steamId: string;
	/** False when the friend ignores party invites. Missing means true. */
	takesInvites?: boolean;
}

/** A friend's party as the friends list shows it. */
export interface FriendParty {
	members: number;
	mode: PartyInviteMode;
	/** True when this player asked to join it and waits for the leader. */
	requested: boolean;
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
	return isPlaylistId(playlistId) ? playlistId : undefined;
}

/** What the size rules need to know of a playlist's current window. */
export interface TeamSizeRules {
	/** A drop-in playlist (free-for-all Expeditions): a public server, so its
	 * team is the playlist's own ceiling, not 6 or Big Squad's 10. */
	dropIn?: boolean;
	label: string;
	/** The playlist's own ceiling, as on `PlaylistDefinition`. */
	maxPlayers: number;
	/** Mercs a match needs before it starts. The queue fills the rest. */
	minPlayers: number;
	/** The modifiers of the current window. */
	modifiers: readonly string[];
}

/**
 * The most mercs one match of this window holds: 6, or up to 10 when the
 * window runs Big Squad, never more than the playlist's own ceiling. A
 * drop-in server takes its whole ceiling (Expeditions: 32).
 */
export function teamSize(
	rules: Pick<TeamSizeRules, "dropIn" | "maxPlayers" | "modifiers">
): number {
	if (rules.dropIn === true) {
		return Math.max(1, Math.trunc(rules.maxPlayers));
	}
	const cap = rules.modifiers.includes(BIG_SQUAD_MODIFIER)
		? BIG_SQUAD_TEAM_SIZE
		: STOCK_TEAM_SIZE;
	return Math.max(1, Math.min(cap, Math.trunc(rules.maxPlayers)));
}

/**
 * Why a party cannot queue for a playlist:
 * - `needs_big_squad`: the playlist can take a team this big, but not today.
 * - `too_big`: the playlist never takes a team this big.
 */
export type PartyFitProblem = "needs_big_squad" | "too_big";

export interface PartyFit {
	/** Mercs the queue adds before the match can start. 0 when none. */
	fillFromQueue: number;
	ok: boolean;
	problem: PartyFitProblem | null;
	/** One short line for the player, or null when the party fits. */
	reason: string | null;
	teamSize: number;
}

/**
 * Whether a party of `partySize` mercs can queue for this window. A party
 * smaller than `minPlayers` can still queue: the queue seats other mercs
 * with it, so that is reported in `fillFromQueue`, never as a refusal.
 */
export function partyFit(rules: TeamSizeRules, partySize: number): PartyFit {
	const size = Math.max(1, Math.trunc(partySize));
	const seats = teamSize(rules);
	const fillFromQueue = Math.max(0, Math.trunc(rules.minPlayers) - size);
	if (size <= seats) {
		return {
			fillFromQueue,
			ok: true,
			problem: null,
			reason: null,
			teamSize: seats,
		};
	}
	const bigSquadWouldFit =
		!rules.modifiers.includes(BIG_SQUAD_MODIFIER) &&
		size <= Math.min(BIG_SQUAD_TEAM_SIZE, Math.trunc(rules.maxPlayers));
	return {
		fillFromQueue: 0,
		ok: false,
		problem: bigSquadWouldFit ? "needs_big_squad" : "too_big",
		// The short line of the picker and the order sheet. "today" when a
		// Big Squad window of the same playlist would take the party.
		reason: `Up to ${seats} mercs${bigSquadWouldFit ? " today" : ""}; your party has ${size}`,
		teamSize: seats,
	};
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
