import type { PlaylistEntry, PlaylistId } from "@renown/game-data";
import { isAotSide, isPlaylistId, missionKey } from "@renown/game-data";
import type { StoredServerHeartbeat } from "./domain";
import {
	CREW_HOLD_MAX_MS,
	SEAT_FRESH_MS,
	type StoredQueueMatch,
	type StoredQueueTicket,
} from "./matchmaking-model";

/**
 * The playlist a live server counts toward. A server older than playlists
 * runs the default one for its mode, as the web portal assumes too.
 */
export function heartbeatPlaylistId(
	heartbeat: Pick<StoredServerHeartbeat, "mode" | "playlistId">
): PlaylistId {
	if (isPlaylistId(heartbeat.playlistId)) {
		return heartbeat.playlistId;
	}
	return heartbeat.mode === "expedition" ? "expeditions" : "missions";
}

/**
 * The playlist a live server plays for the queue, or null for a server on
 * Attack on Teufort. An AOT server with no playlist says mode "rift" like a
 * Missions server, so its AOT type, its mode or a map that is not MvM tells
 * it apart: the queue never takes it for a Missions server (#90).
 */
export function queuePlaylistId(
	heartbeat: Pick<StoredServerHeartbeat, "mode" | "playlistId"> & {
		map?: unknown;
		serverType?: unknown;
	}
): PlaylistId | null {
	if (isPlaylistId(heartbeat.playlistId)) {
		return heartbeat.playlistId;
	}
	const map = heartbeat.map;
	const offMvm =
		typeof map === "string" &&
		map !== "" &&
		map !== "unknown" &&
		!map.startsWith("mvm_");
	if (heartbeat.serverType === "aot" || heartbeat.mode === "aot" || offMvm) {
		return null;
	}
	return heartbeatPlaylistId(heartbeat);
}

/**
 * The crew hold of a heartbeat as it is stored: who the server holds slots
 * for and until when. A hold that already ended, or names nobody, is none.
 */
export function crewHold(
	heartbeat: { crewHeld?: readonly string[]; crewHeldUntil?: string },
	now: number
): { crewHeld: string[]; crewHeldUntil: Date | null } {
	const until = Date.parse(heartbeat.crewHeldUntil ?? "");
	const crewHeld = [...new Set(heartbeat.crewHeld ?? [])];
	if (!Number.isFinite(until) || until <= now || crewHeld.length === 0) {
		return { crewHeld: [], crewHeldUntil: null };
	}
	return {
		crewHeld,
		crewHeldUntil: new Date(Math.min(until, now + CREW_HOLD_MAX_MS)),
	};
}

/** The Steam IDs a server still holds slots for. */
export function heldCrew(
	heartbeat: Pick<StoredServerHeartbeat, "crewHeld" | "crewHeldUntil">,
	now: number
): readonly string[] {
	return (heartbeat.crewHeldUntil?.getTime() ?? 0) > now
		? (heartbeat.crewHeld ?? [])
		: [];
}

/** The way back to the server a player's crew plays on. */
export type CrewRejoin = {
	connectAddress: string;
	/** The mission the server runs, when the window knows it. */
	entryId: string | null;
	/** When the server lets go of the slot. */
	expiresAt: Date;
	label: string;
	/** Where the server runs and how a browser times its ping, when known. */
	location: string | null;
	mapId: string;
	pingUrl: string | null;
	playlistId: PlaylistId;
	serverId: string;
};

/**
 * The server that holds a slot for the player because they played its last
 * run, if one does. Only a server that reported lately counts.
 */
export function crewRejoin(
	steamId: string,
	heartbeats: readonly StoredServerHeartbeat[],
	entriesOf: (playlistId: PlaylistId) => readonly PlaylistEntry[],
	now: number
): CrewRejoin | null {
	for (const heartbeat of heartbeats) {
		if (
			!heartbeat.connectAddress ||
			now - heartbeat.syncedAt.getTime() > SEAT_FRESH_MS ||
			!heldCrew(heartbeat, now).includes(steamId)
		) {
			continue;
		}
		const playlistId = queuePlaylistId(heartbeat);
		if (!playlistId) {
			continue;
		}
		return {
			connectAddress: heartbeat.connectAddress,
			entryId: serverEntry(heartbeat, entriesOf(playlistId))?.id ?? null,
			expiresAt: heartbeat.crewHeldUntil ?? new Date(now),
			label: heartbeat.label,
			location: heartbeat.location ?? null,
			mapId: heartbeat.map,
			pingUrl: heartbeat.pingUrl ?? null,
			playlistId,
			serverId: heartbeat.serverId,
		};
	}
	return null;
}

/** True while the slot of a ticket is still held for its player. */
export function hasHeldSlot(
	ticket: Pick<StoredQueueTicket, "match">,
	now: number
): ticket is { match: StoredQueueMatch } {
	return (
		Boolean(ticket.match) && (ticket.match?.expiresAt.getTime() ?? 0) > now
	);
}

/** What the queue holds on one server. */
export type QueueHold = {
	count: number;
	parties: Set<string>;
	/** The mercs the server reported when the oldest of its slots was held. */
	playersBefore: number;
	steamIds: Set<string>;
};

/** The slots the queue holds, by server. A hold that ended is none. */
export function queueHolds(
	tickets: readonly Pick<StoredQueueTicket, "_id" | "match" | "partyId">[],
	now: number
): Map<string, QueueHold> {
	const holds = new Map<string, QueueHold>();
	for (const ticket of tickets) {
		if (hasHeldSlot(ticket, now)) {
			const { playersAtHold, serverId } = ticket.match;
			const hold = holds.get(serverId) ?? {
				count: 0,
				parties: new Set<string>(),
				playersBefore: Number.POSITIVE_INFINITY,
				steamIds: new Set<string>(),
			};
			hold.count += 1;
			hold.steamIds.add(ticket._id);
			if (ticket.partyId) {
				hold.parties.add(ticket.partyId);
			}
			// A hold without a count is from an older version: nobody is
			// taken to have joined for it.
			hold.playersBefore = Math.min(
				hold.playersBefore,
				playersAtHold ?? Number.POSITIVE_INFINITY
			);
			holds.set(serverId, hold);
		}
	}
	return holds;
}

/**
 * The slots of a server that are kept and not taken yet: `queued` by the
 * queue, `crew` for the mercs of its last run. A server reports how many
 * players it has, not who they are, so each one beyond the count it had when
 * the slots were held is taken to be a merc they were held for. A crew member
 * who got a slot through the queue is counted by that slot, not twice.
 */
export function untakenSlots(
	heartbeat: Pick<
		StoredServerHeartbeat,
		"crewHeld" | "crewHeldUntil" | "players"
	>,
	hold: QueueHold | undefined,
	now: number
): { crew: Set<string>; queued: number } {
	const players = Math.max(0, Math.trunc(heartbeat.players));
	const joined = hold ? Math.max(0, players - hold.playersBefore) : 0;
	return {
		crew: new Set(
			heldCrew(heartbeat, now).filter((steamId) => !hold?.steamIds.has(steamId))
		),
		queued: hold ? Math.max(0, hold.count - joined) : 0,
	};
}

/** The playlists a ticket waits on. */
export function ticketPlaylists(
	ticket: Pick<StoredQueueTicket, "playlistId" | "playlistIds">
): readonly PlaylistId[] {
	return ticket.playlistIds && ticket.playlistIds.length > 0
		? ticket.playlistIds
		: [ticket.playlistId];
}

/**
 * The entry of the window a server runs, from its report. A server names
 * its mission by popfile. A report without a mission counts for the entry of
 * its map when the window has only one there. One that names a mission the
 * window does not have never does: a new week can keep the map and change the
 * mission, and a party would get last week's.
 */
export function serverEntry(
	heartbeat: Pick<StoredServerHeartbeat, "aotSide" | "map" | "missionId">,
	entries: readonly PlaylistEntry[]
): PlaylistEntry | undefined {
	const mission = heartbeat.missionId.toLowerCase();
	const ofMission = entries.filter(
		(entry) => entry.popfile && missionKey(entry.popfile) === mission
	);
	// An Attack and a Defend entry share a popfile: the side the server
	// reports picks one (#177). A server that reports none plays Defend.
	const side = isAotSide(heartbeat.aotSide) ? heartbeat.aotSide : "defend";
	const ofSide = ofMission.filter(
		(entry) => entry.aotSide === null || entry.aotSide === side
	);
	const byMission = ofSide.length > 0 ? ofSide : ofMission;
	// Off MvM the plugin names the mission aot.smx really loaded, and none
	// when the Attack on Teufort plugin is not running: the map alone is no
	// mission there, so a party is never told "ready" for one that did not
	// load (#157).
	if (byMission.length === 0 && !heartbeat.map.startsWith("mvm_")) {
		return;
	}
	if (byMission.length === 1) {
		return byMission[0];
	}
	const pool =
		byMission.length > 0
			? byMission
			: entries.filter((entry) => !(mission && entry.popfile));
	const onMap = pool.filter((entry) => entry.mapId === heartbeat.map);
	return onMap.length === 1 ? onMap[0] : byMission[0];
}

/**
 * The entry a merc seated now would play on a server. A server whose run is
 * over ("starting" with players on, heartbeat.inc) still reports the mission
 * it finished until its next map loads, so it runs none of the window's
 * missions: a merc who asked for that one would land on the next. A window
 * with one mission loads the same one again.
 */
export function playableEntry(
	heartbeat: Pick<
		StoredServerHeartbeat,
		"aotSide" | "map" | "missionId" | "players" | "status"
	>,
	entries: readonly PlaylistEntry[]
): PlaylistEntry | undefined {
	if (
		heartbeat.status === "starting" &&
		heartbeat.players > 0 &&
		entries.length > 1
	) {
		return;
	}
	return serverEntry(heartbeat, entries);
}

/** Waiting tickets as the groups that are seated together, oldest first. */
export function groupTickets(
	tickets: readonly StoredQueueTicket[]
): StoredQueueTicket[][] {
	const groups = new Map<string, StoredQueueTicket[]>();
	for (const ticket of tickets) {
		const key = ticket.partyId ? `party:${ticket.partyId}` : ticket._id;
		const group = groups.get(key);
		if (group) {
			group.push(ticket);
		} else {
			groups.set(key, [ticket]);
		}
	}
	return [...groups.values()];
}
