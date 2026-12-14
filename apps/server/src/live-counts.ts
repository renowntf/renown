import {
	buildLiveCounts,
	LIVE_COUNTS_EVENT,
	type LiveCounts,
	type LiveLobbyPlaylist,
	type LobbyState,
	sameLiveCounts,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { ONLINE_WINDOW_MS } from "./activity-store";
import type { StoredServerHeartbeat } from "./domain";
import { eventBus, publishEvent } from "./events";
import { liveServerType } from "./server-pool";
import { TICKET_TTL_MS } from "./services/queue-model";

// Live counts (game-data live-counts.ts): the queue's lobby, the live
// servers and the open chat streams, kept here as they change and pushed on
// the topic `live-counts` when the numbers differ from the last push. Fed
// from the write paths: every lobby the queue works out
// (services/queue-view.ts), each server heartbeat
// (routes/game-server-heartbeat.ts) and the bus's count of chat streams.
//
// Two changes come with no write: a server that stops reporting drops out
// when its last heartbeat is too old, and tickets nobody refreshes run out.
// For those one timer is set for the moment the next of them is due. It is
// a deadline, not a poll: nothing is set while no server is live and nobody
// waits.

type LiveServer = Pick<
	StoredServerHeartbeat,
	| "label"
	| "map"
	| "maxPlayers"
	| "mode"
	| "players"
	| "playlistId"
	| "serverId"
	| "serverType"
	| "status"
> & { private?: boolean | null; syncedAt: Date };

/** A moment's slack, so a deadline is past when its timer runs. */
const SLACK_MS = 1000;

let lobby: LiveLobbyPlaylist[] = [];
let queued = 0;
/** When the lobby was last worked out. */
let lobbyAt = 0;
let servers: Map<string, LiveServer> | null = null;
let published: LiveCounts | null = null;
let deadline: ReturnType<typeof setTimeout> | undefined;
let refreshLobby: (() => void) | null = null;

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
		queued,
		servers: live.map((server) => ({
			label: server.label,
			map: server.map,
			maxPlayers: server.maxPlayers,
			players: server.players,
			// What it runs now, as the pool moved it (server-pool.ts).
			playlistId: liveServerType(server),
			serverId: server.serverId,
		})),
	});
}

/** Sets the timer for the next change that comes with no write. */
function setDeadline(now: number): void {
	clearTimeout(deadline);
	const due = [...(servers?.values() ?? [])]
		.map((server) => server.syncedAt.getTime() + ONLINE_WINDOW_MS)
		.filter((at) => at > now);
	if (queued > 0) {
		due.push(lobbyAt + TICKET_TTL_MS);
	}
	if (due.length === 0) {
		return;
	}
	deadline = setTimeout(
		() => {
			const at = Date.now();
			if (queued > 0 && at >= lobbyAt + TICKET_TTL_MS) {
				// The queue works the lobby out again and notes it here. Should
				// that fail, the next try is one ticket lifetime on.
				lobbyAt = at;
				refreshLobby?.();
			}
			republish(at);
		},
		Math.max(0, Math.min(...due) - now) + SLACK_MS
	);
	// A waiting deadline never keeps the process alive.
	deadline.unref();
}

/** Pushes the counts when they changed since the last push. */
function republish(now: number): void {
	const next = counts(now);
	if (!sameLiveCounts(published, next)) {
		published = next;
		publishEvent("live-counts", LIVE_COUNTS_EVENT, next);
	}
	setDeadline(now);
}

// The number of open chat streams is part of the counts.
eventBus().watchListeners("chat", () => republish(Date.now()));

/** How the lobby is worked out again when the waiting tickets run out. */
export function onLobbyDeadline(refresh: () => void): void {
	refreshLobby = refresh;
}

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
	republish(now);
}

/**
 * The queue worked its lobby out. `queuedMercs` is how many mercs wait on
 * any playlist, each counted once.
 */
export function noteLobby(
	state: LobbyState,
	queuedMercs: number,
	now: number
): void {
	lobby = state.playlists.map((entry) => ({
		openSlots: entry.openSlots,
		playlistId: entry.playlistId,
		queued: entry.queued,
		servers: entry.servers,
	}));
	queued = queuedMercs;
	lobbyAt = now;
	republish(now);
}

/**
 * A server's heartbeat was stored. Without `private` (its access could not
 * be read) the server keeps the access it had.
 */
export function noteLiveServer(server: LiveServer, now: number): void {
	servers ??= new Map();
	servers.set(server.serverId, {
		...server,
		private: server.private ?? servers.get(server.serverId)?.private,
	});
	republish(now);
}

/** The counts now, for GET /api/renown/live-counts. */
export function currentLiveCounts(now: number): LiveCounts {
	return counts(now);
}

/** Forgets everything (tests). */
export function forgetLiveCounts(): void {
	clearTimeout(deadline);
	lobby = [];
	queued = 0;
	lobbyAt = 0;
	servers = null;
	published = null;
}
