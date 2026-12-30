import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	route,
} from "../http";
import { softly } from "../lib/or-default";
import { noteLiveServer } from "../live-counts";
import { crewHold } from "../matchmaking";
import { heartbeatAnnouncements } from "../notification-producers";
import { settleHeartbeat } from "../private-server-store";
import { serverHeartbeatSchema } from "../schemas";
import type { ServerAccess } from "../server-access-store";
import { heartbeatBuildFields } from "../server-builds";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { Fleet } from "../services/fleet";
import { Queue, type ServerRoster } from "../services/queue";
import { heartbeatRunFields } from "../short-handed-store";
import { ONLINE_WINDOW_MS } from "../store";
import { CLOCK_SKEW_MS } from "./game-server-shared";

/**
 * Whether a heartbeat is older than the report already stored. Reports are
 * ordered by the time the game server took them, then by its counter. The
 * counter starts again from zero when the plugin reloads (a restart, a
 * switch of playlist), so a lower one with a later time is a fresh report,
 * not a stale one: refusing it kept the server on its old mission for
 * minutes, and the queue gave up on it (#90). An expired report is always
 * replaced.
 */
export function isStaleHeartbeat(
	existing: Readonly<Record<string, unknown>> | null,
	heartbeat: { sequence: number; syncedAt: string },
	now: number
): boolean {
	if (
		!existing ||
		typeof existing.sequence !== "number" ||
		!(existing.syncedAt instanceof Date) ||
		existing.syncedAt.getTime() < now - ONLINE_WINDOW_MS
	) {
		return false;
	}
	const sentAt = Date.parse(heartbeat.syncedAt);
	const storedAt = existing.syncedAt.getTime();
	if (sentAt !== storedAt) {
		return sentAt < storedAt;
	}
	return heartbeat.sequence <= existing.sequence;
}

/**
 * The game server's heartbeat: where it runs, who is on it and what it
 * plays. The answer carries its access list and the live announcements.
 */
export function registerHeartbeatRoute(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/server-heartbeat",
		route(
			Effect.fn("POST /api/renown/server-heartbeat")(function* (c) {
				const database = yield* Database;
				const cache = yield* BootstrapCache;
				const gameServers = yield* requireGameServer(
					c,
					"Heartbeat endpoint is not configured"
				);
				yield* requireJson(c, "Heartbeat payload must be JSON");
				const heartbeat = yield* decode(
					serverHeartbeatSchema,
					yield* jsonBody(c),
					403,
					"Invalid heartbeat server"
				);
				if (!gameServers.isKnown(heartbeat.serverId)) {
					return yield* refuse(403, "Invalid heartbeat server");
				}

				const settled = yield* Effect.gen(function* () {
					yield* database.run((db) =>
						db
							.collection("renown_server_heartbeats")
							.createIndex({ serverId: 1 }, { unique: true })
					);
					const now = yield* Clock.currentTimeMillis;
					const syncedAt = Date.parse(heartbeat.syncedAt);
					if (
						!Number.isFinite(syncedAt) ||
						Math.abs(now - syncedAt) > CLOCK_SKEW_MS
					) {
						return yield* refuse(400, "Heartbeat timestamp is not current");
					}
					const existing = yield* database.run((db) =>
						db.collection("renown_server_heartbeats").findOne(
							{ serverId: heartbeat.serverId },
							{
								projection: {
									buildMissingSince: 1,
									sequence: 1,
									syncedAt: 1,
								},
							}
						)
					);
					if (isStaleHeartbeat(existing, heartbeat, now)) {
						return yield* refuse(409, "Stale heartbeat");
					}
					// Private or public (server-access-store.ts), after the rules
					// of a Pass holder's server ran (private-server-store.ts).
					// When it cannot be read, the answer leaves it out and the
					// game server keeps what it had.
					const { access, claimed } = yield* database
						.run((db) =>
							settleHeartbeat(
								db,
								heartbeat.serverId,
								{
									...crewHold(heartbeat, now),
									...heartbeatRunFields(heartbeat),
									map: heartbeat.map,
									missionId: heartbeat.missionId,
									players: heartbeat.players,
								},
								new Date(now)
							)
						)
						.pipe(
							softly(
								"Renown could not read a server's access",
								(): { access: ServerAccess | null; claimed: boolean } => ({
									access: null,
									// Unknown: the fleet leaves the server awake.
									claimed: true,
								})
							)
						);
					yield* database.run((db) =>
						db.collection("renown_server_heartbeats").updateOne(
							{ serverId: heartbeat.serverId },
							{
								$set: {
									// The builds it runs, for the staff list (server-builds.ts).
									...heartbeatBuildFields(
										heartbeat,
										existing,
										new Date(heartbeat.syncedAt)
									),
									connectAddress: heartbeat.connectAddress || null,
									...crewHold(heartbeat, now),
									label: heartbeat.label,
									// Where it runs and how a browser times its ping.
									location: heartbeat.location ?? null,
									map: heartbeat.map,
									maxPlayers: heartbeat.maxPlayers,
									missionId: heartbeat.missionId,
									mode: heartbeat.mode,
									pingUrl: heartbeat.pingUrl ?? null,
									players: heartbeat.players,
									playlistId: heartbeat.playlistId ?? null,
									// The playlists its build runs (server-pool.ts).
									playlists: heartbeat.playlists ?? null,
									// A run in progress and its open seats (short-handed-store.ts).
									...heartbeatRunFields(heartbeat),
									// The live list and the queue leave it out.
									...(access ? { private: access.private } : {}),
									// What it runs off the playlists, its slots, and whether it
									// can run AOT (server-pool.ts).
									adminHeld: heartbeat.adminHeld ?? null,
									aotReady: heartbeat.aotReady ?? null,
									// The side of its AOT mission (#177).
									aotSide: heartbeat.aotSide ?? null,
									sequence: heartbeat.sequence,
									serverType: heartbeat.serverType ?? null,
									slots: heartbeat.slots ?? null,
									status: heartbeat.status,
									syncedAt: new Date(heartbeat.syncedAt),
								},
								$setOnInsert: { firstSeenAt: new Date() },
							},
							{ upsert: true }
						)
					);
					// The live counts follow each stored heartbeat (live-counts.ts).
					noteLiveServer(
						{
							label: heartbeat.label,
							map: heartbeat.map,
							maxPlayers: heartbeat.maxPlayers,
							mode: heartbeat.mode,
							players: heartbeat.players,
							playlistId: heartbeat.playlistId ?? null,
							private: access?.private,
							serverId: heartbeat.serverId,
							serverType: heartbeat.serverType ?? null,
							status: heartbeat.status,
							syncedAt: new Date(heartbeat.syncedAt),
						},
						now
					);
					return { access, claimed };
				}).pipe(orUnavailable("Could not persist heartbeat"));
				const { access, claimed } = settled;

				yield* cache.invalidate;
				// The admin's live game announcements (notifications.inc).
				const announcements = yield* heartbeatAnnouncements(
					new Date(yield* Clock.currentTimeMillis)
				);
				// The queue's roster here: every merc it holds a slot for
				// (`queued`) and those still on their way (`inbound`). The server
				// waits for them, then starts the wave by itself
				// (renown/inbound.inc, renown/auto_ready.inc). A failed read
				// sends empty lists: the server then waits for nobody.
				const roster = yield* (yield* Queue)
					.roster(heartbeat.serverId)
					.pipe(
						softly(
							"Renown could not read the mercs on their way to a server",
							(): ServerRoster | null => null
						)
					);
				const { inbound, queued } = roster ?? { inbound: [], queued: [] };
				// An on-demand server nobody is on, holds a slot for or is on
				// the way to goes back to sleep before its next paid hour
				// (alchemy-fleet-idle.ts). Fixed servers are left alone, and so
				// is one a Pass holder has open.
				const now = yield* Clock.currentTimeMillis;
				yield* (yield* Fleet)
					.idle({
						connectAddress: heartbeat.connectAddress || null,
						empty:
							!claimed &&
							heartbeat.players === 0 &&
							crewHold(heartbeat, now).crewHeld.length === 0 &&
							roster !== null &&
							queued.length === 0 &&
							inbound.length === 0,
						sequence: heartbeat.sequence,
						serverId: heartbeat.serverId,
					})
					.pipe(
						Effect.tap((name) =>
							name
								? Effect.logInfo(`Renown put the empty server ${name} to sleep`)
								: Effect.void
						),
						softly(
							"Renown could not put an empty server to sleep",
							(): string | null => null
						)
					);
				// A private server turns away everyone not on `allow`; a public
				// one (the default) never turns anyone away.
				return c.json(
					{
						accepted: true,
						...(access ? { allow: access.allow, private: access.private } : {}),
						...announcements,
						inbound,
						queued,
					},
					202
				);
			})
		)
	);
}
