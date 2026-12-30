import { isAotSide, isPlaylistId } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type {
	PublicActivityServer,
	StoredServerHeartbeat,
	StoredServerProgress,
} from "./domain";
import { orDefault } from "./lib/or-default";
import { heldCrew } from "./matchmaking-crew";
import { privateServers } from "./server-access-store";
import { liveServerType, runUnderway } from "./server-pool";
import { Database } from "./services/database";
import { readSummaries } from "./steam-friends";

// The live game servers the portal lists, from their heartbeats and the
// progress their players reported.

/** A server or player counts as online for this long after its last report. */
export const ONLINE_WINDOW_MS = 180_000;

function serverOfHeartbeat(
	heartbeat: StoredServerHeartbeat,
	now: number
): PublicActivityServer {
	const held = heldCrew(heartbeat, now).length;
	return {
		connectAddress: heartbeat.connectAddress,
		// How many slots it holds for mercs who dropped out, never whose.
		...(held > 0 ? { heldSlots: held } : {}),
		id: heartbeat.serverId,
		// A run under way, for the Play button's line (short-handed.ts).
		inProgress: runUnderway(heartbeat)
			? {
					wave: Math.max(1, heartbeat.wave ?? 1),
					waves: Math.max(0, heartbeat.waves ?? 0),
				}
			: null,
		...(isAotSide(heartbeat.aotSide) ? { aotSide: heartbeat.aotSide } : {}),
		label: heartbeat.label,
		mapId: heartbeat.map,
		maxPlayers: heartbeat.maxPlayers,
		members: [],
		mission: heartbeat.missionId || "Operation in progress",
		mode: heartbeat.mode,
		players: heartbeat.players,
		// For the Expeditions card: the player's ping.
		location: heartbeat.location ?? null,
		pingUrl: heartbeat.pingUrl ?? null,
		// What it runs now, as the pool moved it (server-pool.ts).
		serverType: liveServerType(heartbeat),
		status: heartbeat.status,
		...(isPlaylistId(heartbeat.playlistId)
			? { playlistId: heartbeat.playlistId }
			: {}),
	};
}

/** A server known only from its players' progress (no heartbeat yet). */
function serverOfProgress(
	serverId: string,
	map: string,
	mode: PublicActivityServer["mode"]
): PublicActivityServer {
	return {
		connectAddress: null,
		id: serverId,
		label: serverId,
		mapId: map,
		maxPlayers: 6,
		members: [],
		mission: mode === "rift" ? "Mission in progress" : "Run in progress",
		mode,
		players: 0,
		status: "live",
	};
}

/** Each server once, with the players its progress rows name. */
function groupActivity(
	heartbeats: readonly StoredServerHeartbeat[],
	rows: readonly StoredServerProgress[],
	/** Steam names by Steam ID; a merc without one shows as "Steam 123456". */
	names: ReadonlyMap<string, { displayName: string }>,
	now: number
): PublicActivityServer[] {
	const heartbeatServers = new Set(
		heartbeats.map((heartbeat) => heartbeat.serverId)
	);
	const grouped = new Map<string, PublicActivityServer>();
	for (const heartbeat of heartbeats) {
		grouped.set(heartbeat.serverId, serverOfHeartbeat(heartbeat, now));
	}
	for (const row of rows) {
		if (
			typeof row.serverId !== "string" ||
			typeof row.map !== "string" ||
			typeof row.mode !== "string" ||
			!["rift", "expedition", "aot"].includes(row.mode)
		) {
			continue;
		}
		const current =
			grouped.get(row.serverId) ??
			serverOfProgress(row.serverId, row.map, row.mode);
		if (!heartbeatServers.has(row.serverId)) {
			current.players += 1;
		}
		if (typeof row.steamId === "string") {
			const displayName =
				names.get(row.steamId)?.displayName || `Steam ${row.steamId.slice(-6)}`;
			if (
				!current.members.some((member) => member.displayName === displayName)
			) {
				current.members.push({ displayName, status: "In game" });
			}
		}
		grouped.set(row.serverId, current);
	}
	return [...grouped.values()];
}

/**
 * The game servers that reported in the online window. A missing heartbeat
 * means the server is not shown as online.
 */
export const readActivityServers = Effect.gen(function* () {
	const database = yield* Database;
	const now = yield* Clock.currentTimeMillis;
	const cutoff = new Date(now - ONLINE_WINDOW_MS);
	const [reported, progress, hidden] = yield* Effect.all(
		[
			database.run((db) =>
				db
					.collection<StoredServerHeartbeat>("renown_server_heartbeats")
					// A private server (server-access-store.ts) is not listed.
					.find({ private: { $ne: true }, syncedAt: { $gte: cutoff } })
					.limit(100)
					.toArray()
			),
			database.run((db) =>
				db
					.collection<StoredServerProgress>("renown_server_progress")
					// Only what the list shows: a row also holds the merc's whole
					// inventory, stats and contracts.
					.find(
						{ syncedAt: { $gte: cutoff } },
						{ projection: { map: 1, mode: 1, serverId: 1, steamId: 1 } }
					)
					.limit(500)
					.toArray()
			),
			database.run((db) => privateServers(db)),
		],
		{ concurrency: "unbounded" }
	);
	// A merc's progress names the server they play on too: a private one is left
	// out of both, or its players would list it again.
	const heartbeats = reported.filter((row) => !hidden.has(row.serverId));
	const rows = progress.filter(
		(row) => typeof row.serverId !== "string" || !hidden.has(row.serverId)
	);
	// A Steam failure keeps the stand-in names, never the list.
	const steamIds = [
		...new Set(
			rows.flatMap((row) =>
				typeof row.steamId === "string" ? [row.steamId] : []
			)
		),
	];
	const names =
		steamIds.length === 0
			? new Map<string, { displayName: string }>()
			: yield* Effect.promise(() =>
					readSummaries(steamIds, now).catch(
						() => new Map<string, { displayName: string }>()
					)
				);
	return groupActivity(heartbeats, rows, names, now);
}).pipe(orDefault((): PublicActivityServer[] => []));
