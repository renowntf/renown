import {
	buildLiveCounts,
	type LiveCounts,
	type LiveLobbyPlaylist,
	type LobbyState,
	sameLiveCounts,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "./domain";
import { eventBus, publishEvent } from "./events";
import { heartbeatPlaylistId } from "./matchmaking";
import { ONLINE_WINDOW_MS } from "./store";

// Live counts (game-data live-counts.ts): the queue's lobby, the live
// servers and the open chat streams, kept here as they change and pushed on
// the topic `live-counts` when the numbers differ from the last push. Fed
// from the write paths only: the queue (services/queue.ts), each server
// heartbeat (routes/game-server.ts) and the bus's count of chat streams.

export const LIVE_COUNTS_EVENT = "live-counts.changed";

type LiveServer = Pick<
	StoredServerHeartbeat,
	| "label"
	| "map"
	| "maxPlayers"
	| "mode"
	| "players"
	| "playlistId"
	| "serverId"
	| "status"
> & { private?: boolean | null; syncedAt: Date };

let lobby: LiveLobbyPlaylist[] = [];
let servers: Map<string, LiveServer> | null = null;
let published: LiveCounts | null = null;

function counts(now: number): LiveCounts {
	const live = [...(servers?.values() ?? [])].filter(
		(server) =>
			server.private !== true &&
			now - server.syncedAt.getTime() < ONLINE_WINDOW_MS
	);
	return buildLiveCounts({
		at: new Date(now),
		inChat: eventBus().listeners("chat"),
		lobby,
		servers: live.map((server) => ({
			label: server.label,
			map: server.map,
			maxPlayers: server.maxPlayers,
			players: server.players,
			playlistId: heartbeatPlaylistId(server),
			serverId: server.serverId,
		})),
	});
}

/** Pushes the counts when they changed since the last push. */
function republish(now: number): void {
	const next = counts(now);
	if (!sameLiveCounts(published, next)) {
		published = next;
		publishEvent("live-counts", LIVE_COUNTS_EVENT, next);
	}
}

// The number of open chat streams is part of the counts.
eventBus().watchListeners("chat", () => republish(Date.now()));

/** The live servers from the database, once, after a restart. */
export async function loadLiveServers(db: Db, now: number): Promise<void> {
	if (servers) {
		return;
	}
	const rows = await db
		.collection<LiveServer>("renown_server_heartbeats")
		.find({ syncedAt: { $gte: new Date(now - ONLINE_WINDOW_MS) } })
		.limit(200)
		.toArray();
	servers ??= new Map(rows.map((row) => [row.serverId, row]));
}

/** The queue's lobby changed (or may have). */
export function noteLobby(state: LobbyState, now: number): void {
	lobby = state.playlists.map((entry) => ({
		openSlots: entry.openSlots,
		playlistId: entry.playlistId,
		queued: entry.queued,
		servers: entry.servers,
	}));
	republish(now);
}

/** A server's heartbeat was stored. */
export function noteLiveServer(server: LiveServer, now: number): void {
	servers ??= new Map();
	servers.set(server.serverId, server);
	republish(now);
}

/** The counts now, for GET /api/renown/live-counts. */
export function currentLiveCounts(now: number): LiveCounts {
	return counts(now);
}

/** Forgets everything (tests). */
export function forgetLiveCounts(): void {
	lobby = [];
	servers = null;
	published = null;
}
