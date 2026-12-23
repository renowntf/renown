import {
	DEFAULT_PROFILE,
	isPlaylistId,
	type PlaylistId,
} from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import {
	hasHeldSlot,
	queuePlaylistId,
	heldCrew,
	SEAT_FRESH_MS,
} from "./matchmaking";
import type { StoredQueueTicket } from "./matchmaking-model";
import {
	POST_MATCH_GROUPS,
	POST_MATCH_PLAYERS,
	type StoredGroup,
	type StoredPostMatch,
} from "./post-match-model";
import type { PartyView } from "./post-match-rules";
import { keepPlaying } from "./party-presence";
import { PARTIES, pruneParty, type StoredParty } from "./party-rules";
import { playIsOpen } from "./play-gate";
import { storedUserIds } from "./steam-account";
import { steamAvatar } from "./steam-friends";

// The reads and writes of post-match: its own two collections, and what it
// looks up elsewhere (the merc's account, party, queue ticket and the game
// server that last synced them). services/post-match.ts calls these.

export function postMatchPlayers(db: Db) {
	return db.collection<StoredPostMatch>(POST_MATCH_PLAYERS);
}

export function postMatchGroups(db: Db) {
	return db.collection<StoredGroup>(POST_MATCH_GROUPS);
}

export async function ensurePostMatchIndexes(db: Db): Promise<void> {
	await postMatchPlayers(db).createIndex(
		{ expiresAt: 1 },
		{ expireAfterSeconds: 0 }
	);
	await postMatchPlayers(db).createIndex({
		"requeue.state": 1,
		"requeue.dueAt": 1,
	});
	await postMatchGroups(db).createIndex(
		{ expiresAt: 1 },
		{ expireAfterSeconds: 0 }
	);
	await postMatchGroups(db).createIndex({ memberIds: 1, openedAt: -1 });
	await postMatchGroups(db).createIndex({ state: 1, endsAt: 1 });
}

/** The latest group a merc is in, while it is kept. */
export async function readGroupOf(
	db: Db,
	steamId: string
): Promise<StoredGroup | null> {
	const rows = await postMatchGroups(db)
		.find({ memberIds: steamId })
		.sort({ openedAt: -1 })
		.limit(1)
		.toArray();
	return rows[0] ?? null;
}

/** The signed-in identity of a merc the API acts for without a request. */
export interface ActingPlayer {
	/** False when the account is banned. */
	allowed: boolean;
	displayName: string;
	image: string | null;
	/** False before the servers open, unless the account is an admin's. */
	mayQueue: boolean;
	steamId: string;
	userId: string;
}

type StoredAccount = {
	accountId?: string;
	providerId?: string;
	userId?: unknown;
};
type StoredUser = {
	_id: string | ObjectId;
	banExpires?: unknown;
	banned?: unknown;
	image?: unknown;
	name?: unknown;
	role?: unknown;
};

/**
 * The Renown account linked to a Steam ID, as the queue needs it, or null
 * for a merc who only ever played (no account: no site, no setting).
 */
export async function actingPlayer(
	db: Db,
	steamId: string,
	now: number
): Promise<ActingPlayer | null> {
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return null;
	}
	const userId = String(account.userId);
	const user = await db
		.collection<StoredUser>("user")
		.findOne({ _id: { $in: storedUserIds(userId) } });
	const banEnds =
		user?.banExpires instanceof Date ? user.banExpires.getTime() : null;
	const banned = user?.banned === true && (banEnds === null || banEnds > now);
	const name = typeof user?.name === "string" ? user.name.trim() : "";
	return {
		allowed: !banned,
		displayName: name.slice(0, 64) || DEFAULT_PROFILE.displayName,
		image: steamAvatar(user?.image),
		mayQueue: playIsOpen() || user?.role === "admin",
		steamId,
		userId,
	};
}

/** The merc's party, when they are in one of two or more. */
export async function partyOf(
	db: Db,
	steamId: string,
	now: number
): Promise<(PartyView & { party: StoredParty }) | null> {
	const stored = await db
		.collection<StoredParty>(PARTIES)
		.findOne({ memberIds: steamId });
	const party = stored
		? pruneParty(await keepPlaying(db, stored, now), now)
		: null;
	if (!(party && party.members.length > 1)) {
		return null;
	}
	const leader = party.members.find(
		(member) => member.steamId === party.leaderId
	);
	return {
		leaderId: party.leaderId,
		leaderName: leader?.displayName ?? DEFAULT_PROFILE.displayName,
		party,
		partyId: party._id,
		size: party.members.length,
	};
}

/** The queue tickets of these mercs that still stand, by Steam ID. */
export async function ticketsOf(
	db: Db,
	steamIds: readonly string[],
	now: number
): Promise<Map<string, StoredQueueTicket>> {
	if (steamIds.length === 0) {
		return new Map();
	}
	const rows = await db
		.collection<StoredQueueTicket>("renown_queue_tickets")
		.find({ _id: { $in: [...steamIds] } })
		.limit(steamIds.length)
		.toArray();
	// A ticket whose hold ran out is done, as the queue reads it.
	return new Map(
		rows
			.filter((ticket) => !ticket.match || hasHeldSlot(ticket, now))
			.map((ticket) => [ticket._id, ticket])
	);
}

/** The mercs of these whose ticket holds a slot on a server now. */
export function withMatch(
	tickets: ReadonlyMap<string, StoredQueueTicket>,
	now: number
): Set<string> {
	return new Set(
		[...tickets.values()]
			.filter((ticket) => hasHeldSlot(ticket, now))
			.map((ticket) => ticket._id)
	);
}

/** The mercs of these that a game server synced since `since`. */
export async function onGameServers(
	db: Db,
	steamIds: readonly string[],
	since: number
): Promise<Set<string>> {
	if (steamIds.length === 0) {
		return new Set();
	}
	const rows = await db
		.collection<{ steamId: string; syncedAt?: Date }>("renown_server_progress")
		.find({
			steamId: { $in: [...steamIds] },
			syncedAt: { $gte: new Date(since) },
		})
		.limit(steamIds.length * 4)
		.toArray();
	return new Set(rows.map((row) => row.steamId));
}

/**
 * The mercs of these still on the run's server: it reports (as a seat needs)
 * and synced them lately, and does not hold their slot as gone or loading in
 * (its crew hold, matchmaking-crew.ts). They go on there with the crew.
 */
export async function stayingOn(
	db: Db,
	serverId: string,
	steamIds: readonly string[],
	now: number,
	presenceMs: number
): Promise<Set<string>> {
	if (steamIds.length === 0) {
		return new Set();
	}
	const heartbeat = await db
		.collection<StoredServerHeartbeat>("renown_server_heartbeats")
		.findOne({ serverId });
	if (!heartbeat || now - heartbeat.syncedAt.getTime() > SEAT_FRESH_MS) {
		return new Set();
	}
	const away = new Set(heldCrew(heartbeat, now));
	const rows = await db
		.collection<{ serverId: string; steamId: string; syncedAt?: Date }>(
			"renown_server_progress"
		)
		.find({
			serverId,
			steamId: { $in: [...steamIds] },
			syncedAt: { $gte: new Date(now - presenceMs) },
		})
		.limit(steamIds.length)
		.toArray();
	return new Set(
		rows.map((row) => row.steamId).filter((steamId) => !away.has(steamId))
	);
}

/**
 * The playlist a run was played on: the merc's run row says it, else the
 * server's last report, else the server's mode.
 */
export async function runPlaylist(
	db: Db,
	serverId: string,
	runId: string,
	steamId: string
): Promise<PlaylistId> {
	const row = await db
		.collection<{ playlistId?: unknown }>("renown_run_sessions")
		.findOne({ runId, serverId, steamId });
	if (isPlaylistId(row?.playlistId)) {
		return row.playlistId;
	}
	const heartbeat = await db
		.collection<StoredServerHeartbeat>("renown_server_heartbeats")
		.findOne({ serverId });
	return (heartbeat && queuePlaylistId(heartbeat)) || "missions";
}
