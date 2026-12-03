// The scripted queue and lobby in the mock API (see dev-mock-api.ts and
// game-data queue types). EXAMPLE DATA ONLY: the servers and mercs are made up.
//
// A signed-in merc who queues searches for 8 seconds, then a server "starts"
// for 20 seconds, then a slot is held for 5 minutes.
//
//   MOCK_FLEET=off   no servers started on demand

import type {
	ActivityServer,
	LobbyState,
	PlaylistId,
	QueueStatus,
	QueueTicket,
} from "../packages/game-data/src/index";
import {
	isPlaylistId,
	PLAYLIST_IDS,
	playlistById,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";

const fleetOn = process.env.MOCK_FLEET !== "off";

const SEARCH_MS = 8000;
const BOOT_MS = 20_000;
const HOLD_MS = 300_000;

/** The example merc's place in the scripted queue. */
let queued: { joinedAt: number; playlistId: PlaylistId } | null = null;

function queueStatus(servers: readonly ActivityServer[]): QueueStatus {
	const now = Date.now();
	const waited = queued ? now - queued.joinedAt : 0;
	if (queued && waited >= SEARCH_MS + BOOT_MS + HOLD_MS) {
		queued = null;
	}
	const ready = queued !== null && waited >= SEARCH_MS + BOOT_MS;
	const starting = queued !== null && !ready && waited >= SEARCH_MS;
	const bootSeconds = Math.ceil((SEARCH_MS + BOOT_MS - waited) / 1000);

	const lobby: LobbyState = {
		generatedAt: new Date(now).toISOString(),
		playlists: PLAYLIST_IDS.map((playlistId) => {
			const live = servers.filter((server) => server.playlistId === playlistId);
			const mine = queued?.playlistId === playlistId;
			let fleet: LobbyState["playlists"][number]["fleet"] = "off";
			if (fleetOn) {
				fleet = mine && starting ? "starting" : "idle";
			}
			return {
				etaSeconds: mine && starting ? bootSeconds : null,
				fleet,
				openSlots: live.reduce(
					(total, server) => total + server.maxPlayers - server.players,
					0
				),
				playlistId,
				queued: mine && !ready ? 3 : 0,
				servers: live.length,
			};
		}),
	};
	if (!queued) {
		return { lobby, ticket: null };
	}
	let stage: QueueTicket["stage"] = "searching";
	if (ready) {
		stage = "ready";
	} else if (starting) {
		stage = "starting";
	}
	const index = PLAYLIST_IDS.indexOf(queued.playlistId);
	return {
		lobby,
		ticket: {
			etaSeconds: starting ? bootSeconds : null,
			joinedAt: new Date(queued.joinedAt).toISOString(),
			// 203.0.113.0/24 is a documentation range: Steam opens, nothing joins.
			match: ready
				? {
						connectAddress: `203.0.113.${20 + index}:27015`,
						expiresAt: new Date(
							queued.joinedAt + SEARCH_MS + BOOT_MS + HOLD_MS
						).toISOString(),
						label: `Example ${playlistById(queued.playlistId).label} | On demand`,
						serverId: `example-on-demand-${queued.playlistId}`,
					}
				: null,
			mercs: ready ? [] : ["Example Merc", "Example Medic", "Example Engie"],
			playlistId: queued.playlistId,
			position: ready ? 0 : 1,
			stage,
		},
	};
}

/** `/api/renown/lobby`, `/api/renown/queue` and `/api/renown/queue/leave`. */
export async function handleMockQueue(
	request: Request,
	signedIn: boolean,
	/** The example servers, read only when the path is the queue's. */
	servers: () => readonly ActivityServer[]
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	if (pathname === "/api/renown/lobby") {
		return ok(queueStatus(servers()).lobby);
	}
	if (
		pathname !== "/api/renown/queue" &&
		pathname !== "/api/renown/queue/leave"
	) {
		return null;
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	if (pathname.endsWith("/leave")) {
		queued = null;
	} else if (request.method === "POST") {
		const body = await readJsonBody(request);
		if (!isPlaylistId(body.playlistId)) {
			return refuse("Unknown playlist", 400);
		}
		if (queued?.playlistId !== body.playlistId) {
			queued = { joinedAt: Date.now(), playlistId: body.playlistId };
		}
	}
	return ok(queueStatus(servers()));
}
