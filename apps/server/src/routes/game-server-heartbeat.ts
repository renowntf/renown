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
import { noteLiveServer, noteServerAsleep } from "../live-counts";
import { crewHold } from "../matchmaking";
import { heartbeatAnnouncements } from "../notification-producers";
import { settleHeartbeat } from "../private-server-store";
import { serverHeartbeatSchema } from "../schemas";
import type { ServerAccess } from "../server-access-store";
import { heartbeatBuildFields } from "../server-builds";
import { holdsSlot } from "../server-orders";
import { stillEmpty } from "../server-release";
import { endsSleep, markAsleep } from "../server-sleep";
import { Database } from "../services/database";
import { Fleet } from "../services/fleet";
import { Queue, type ServerRoster } from "../services/queue";
import { heartbeatRunFields } from "../short-handed-store";
import { ONLINE_WINDOW_MS } from "../store";
import { settleWorkshopRun, type WorkshopOrder } from "../workshop-run-store";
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

/** What the answer says about the server's access and workshop order. */
interface SettledAccess {
	access: ServerAccess | null;
	/** Somebody has the server, so the fleet leaves it awake. */
	claimed: boolean;
	/** Null: none, or no more. Undefined: unknown, change nothing. */
	workshop?: WorkshopOrder | null;
}

/**
 * The game server's heartbeat: where it runs, who is on it and what it
 * plays. The answer carries its access list and the live announcements.
 */
export function registerHeartbeatRoute(app: Hono<AppEnv>): void {
	/** Whether the unique index stands. A failed build is tried again. */
	let indexed = false;
	app.post(
		"/api/renown/server-heartbeat",
		route(
			Effect.fn("POST /api/renown/server-heartbeat")(function* (c) {
				const database = yield* Database;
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
					// One row per server, before the first write: the build at
					// start (read-indexes.ts) may still run, or have failed.
					if (!indexed) {
						yield* database.run((db) =>
							db
								.collection("renown_server_heartbeats")
								.createIndex({ serverId: 1 }, { unique: true })
						);
						indexed = true;
					}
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
									asleepAt: 1,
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
					// The first report of a server that woke up offers it again;
					// one from on its way down does not (server-sleep.ts).
					const awake = endsSleep(existing, heartbeat, now);
					// Private or public (server-access-store.ts), after the rules
					// of a party's workshop run (workshop-run-store.ts) or a Pass
					// holder's server ran (private-server-store.ts).
					// When it cannot be read, the answer leaves it out and the
					// game server keeps what it had.
					const report = {
						...crewHold(heartbeat, now),
						...heartbeatRunFields(heartbeat),
						map: heartbeat.map,
						missionId: heartbeat.missionId,
						players: heartbeat.players,
						playsWorkshop: heartbeat.playsWorkshop,
						workshop: heartbeat.workshop,
					};
					const { access, claimed, workshop } = yield* database
						.run(async (db): Promise<SettledAccess> => {
							const { serverId } = heartbeat;
							const at = new Date(now);
							const run = await settleWorkshopRun(db, serverId, report, at);
							return run
								? { ...run, claimed: true }
								: {
										...(await settleHeartbeat(db, serverId, report, at)),
										workshop: null,
									};
						})
						.pipe(
							softly(
								"Renown could not read a server's access",
								(): SettledAccess => ({ access: null, claimed: true })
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
									// Its region for the Warlords only (honors-store.ts).
									honorRegion: heartbeat.honorRegion ?? null,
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
									// Whether a party may start a workshop mission on it.
									playsWorkshop: heartbeat.playsWorkshop ?? null,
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
									// Written only when it ends, so a sleep that is marked
									// at this moment stays.
									...(awake ? { asleepAt: null } : {}),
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
							asleepAt: awake ? null : (existing?.asleepAt ?? undefined),
							connectAddress: heartbeat.connectAddress || null,
							...crewHold(heartbeat, now),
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
					return { access, claimed, workshop };
				}).pipe(orUnavailable("Could not persist heartbeat"));
				const { access, claimed, workshop } = settled;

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
				// is one a Pass holder has open. The roster leaves out a party
				// whose mission still loads here, so the slots are asked for
				// (#402). A failed read keeps the server awake. An Azure machine
				// is released when its server sat empty (azure-fleet.ts).
				const now = yield* Clock.currentTimeMillis;
				const nobodyOn =
					!claimed &&
					heartbeat.players === 0 &&
					!heartbeat.connecting &&
					crewHold(heartbeat, now).crewHeld.length === 0;
				const empty =
					nobodyOn &&
					!(yield* holdsSlot(heartbeat.serverId, now).pipe(
						softly(
							"Renown could not read the slots held on a server",
							() => true
						)
					));
				const slept = yield* (yield* Fleet)
					.idle(
						{
							connectAddress: heartbeat.connectAddress || null,
							empty,
							sentAt: new Date(heartbeat.syncedAt),
							sequence: heartbeat.sequence,
							serverId: heartbeat.serverId,
						},
						stillEmpty(database, heartbeat.serverId)
					)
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
				if (slept) {
					// Its last report still looks fresh: nobody is sent there.
					const asleepAt = new Date(yield* Clock.currentTimeMillis);
					yield* database
						.run((db) => markAsleep(db, heartbeat.serverId, asleepAt))
						.pipe(
							Effect.tap(() =>
								Effect.sync(() =>
									noteServerAsleep(heartbeat.serverId, asleepAt)
								)
							),
							softly(
								"Renown could not mark a server that was put to sleep",
								(): null => null
							)
						);
				}
				// A private server turns away everyone not on `allow`; a public
				// one (the default) never turns anyone away.
				return c.json(
					{
						accepted: true,
						...(access ? { allow: access.allow, private: access.private } : {}),
						...announcements,
						inbound,
						queued,
						// A workshop mission to play. Always there when it is known: a
						// plugin only talks about them to an API that says it.
						...(workshop === undefined ? {} : { workshop }),
					},
					202
				);
			})
		)
	);
}
