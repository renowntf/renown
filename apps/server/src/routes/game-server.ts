import {
	type AchievementStrike,
	type MasteryStrike,
	SPELL_SHOP_ITEMS,
	withClassMasteryContracts,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	achievementContractRules,
	strikeAchievementCoins,
} from "../achievement-store";
import { type StoredSpellLoadout, serverContractDefinition } from "../domain";
import { strikeMasteryRanks } from "../mastery-store";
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
import {
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "../renown-sync-schema";
import {
	motdTicketRequestSchema,
	playerConfigQuerySchema,
	serverHeartbeatSchema,
} from "../schemas";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { Queue } from "../services/queue";
import { ONLINE_WINDOW_MS, readRenownConfig } from "../store";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** A report is accepted only when its clock is this close to the API's. */
const CLOCK_SKEW_MS = 300_000;

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
}

/**
 * The endpoints the TF2 plugin calls. Every one needs the sync token and a
 * server ID from the allow-list.
 */
export function registerGameServerRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/server-config",
		route(
			Effect.fn("GET /api/renown/server-config")(function* (c) {
				const gameServers = yield* requireGameServer(
					c,
					"Server config endpoint is not configured"
				);
				if (!gameServers.isKnown(c.req.query("serverId") ?? "")) {
					return yield* refuse(403, "Unknown sync server");
				}
				const config = yield* readRenownConfig;
				return c.json(
					{
						contracts: withClassMasteryContracts(config.contracts).map(
							serverContractDefinition
						),
						operation: config.operation,
						season: config.season,
					},
					200,
					NO_STORE
				);
			})
		)
	);

	app.get(
		"/api/renown/player-config",
		route(
			Effect.fn("GET /api/renown/player-config")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Player config endpoint is not configured"
				);
				const query = yield* decode(
					playerConfigQuerySchema,
					{
						serverId: c.req.query("serverId"),
						steamId: c.req.query("steamId"),
					},
					403,
					"Invalid player config request"
				);
				if (!gameServers.isKnown(query.serverId)) {
					return yield* refuse(403, "Invalid player config request");
				}
				// The server asks this when a player joins it. A slot the queue
				// held for that player is taken now. A failure here must not
				// cost the player their config.
				yield* (yield* Queue)
					.arrived(query.steamId, query.serverId)
					.pipe(Effect.ignore);
				return yield* Effect.gen(function* () {
					const loadout = yield* database.run((db) =>
						db
							.collection<StoredSpellLoadout>("renown_spell_loadouts")
							.findOne({ _id: query.steamId })
					);
					if (!loadout) {
						return yield* refuse(404, "No remote spell loadout");
					}
					const allowedItems = new Set<string>(
						SPELL_SHOP_ITEMS.map((item) => item.id)
					);
					return c.json(
						{
							ownedSpellItems: (loadout.ownedSpellItems ?? []).filter((item) =>
								allowedItems.has(item)
							),
							spellShards: Math.max(0, loadout.spellShards ?? 0),
							weaponSpells: {
								melee: loadout.weaponSpells?.melee ?? null,
								primary: loadout.weaponSpells?.primary ?? null,
								secondary: loadout.weaponSpells?.secondary ?? null,
							},
						},
						200,
						NO_STORE
					);
				}).pipe(orUnavailable("Could not read player config"));
			})
		)
	);

	app.post(
		"/api/renown/motd-ticket",
		route(
			Effect.fn("POST /api/renown/motd-ticket")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"MOTD ticket endpoint is not configured"
				);
				yield* requireJson(c, "MOTD ticket payload must be JSON");
				const request = yield* decode(
					motdTicketRequestSchema,
					yield* jsonBody(c),
					400,
					"Invalid MOTD ticket request"
				);
				if (!gameServers.isKnown(request.serverId)) {
					return yield* refuse(400, "Invalid MOTD ticket request");
				}

				// Only the hash is stored, so a database reader cannot use a ticket.
				const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`;
				const now = yield* Clock.currentTimeMillis;
				yield* database
					.run(async (db) => {
						const collection = db.collection("renown_motd_tickets");
						await collection.createIndex({ tokenHash: 1 }, { unique: true });
						await collection.createIndex(
							{ expiresAt: 1 },
							{ expireAfterSeconds: 0 }
						);
						await collection.insertOne({
							createdAt: new Date(now),
							expiresAt: new Date(now + 60_000),
							purpose: request.purpose,
							serverId: request.serverId,
							steamId: request.steamId,
							tokenHash: await hashMotdTicket(ticket),
							...(request.runId ? { runId: request.runId } : {}),
						});
					})
					.pipe(orUnavailable("Could not create MOTD ticket"));

				return c.json({ ticket }, 201, NO_STORE);
			})
		)
	);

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

				yield* Effect.gen(function* () {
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
						db
							.collection("renown_server_heartbeats")
							.findOne(
								{ serverId: heartbeat.serverId },
								{ projection: { sequence: 1, syncedAt: 1 } }
							)
					);
					// A sequence may restart from zero only after the last report
					// expired, which is what a restarted game server does.
					if (
						existing &&
						typeof existing.sequence === "number" &&
						heartbeat.sequence <= existing.sequence &&
						existing.syncedAt instanceof Date &&
						existing.syncedAt.getTime() >= now - ONLINE_WINDOW_MS
					) {
						return yield* refuse(409, "Stale heartbeat");
					}
					yield* database.run((db) =>
						db.collection("renown_server_heartbeats").updateOne(
							{ serverId: heartbeat.serverId },
							{
								$set: {
									connectAddress: heartbeat.connectAddress || null,
									label: heartbeat.label,
									map: heartbeat.map,
									maxPlayers: heartbeat.maxPlayers,
									missionId: heartbeat.missionId,
									mode: heartbeat.mode,
									players: heartbeat.players,
									playlistId: heartbeat.playlistId ?? null,
									sequence: heartbeat.sequence,
									status: heartbeat.status,
									syncedAt: new Date(heartbeat.syncedAt),
								},
								$setOnInsert: { firstSeenAt: new Date() },
							},
							{ upsert: true }
						)
					);
				}).pipe(orUnavailable("Could not persist heartbeat"));

				yield* cache.invalidate;
				return c.json({ accepted: true }, 202);
			})
		)
	);

	app.post(
		"/api/renown/server-sync",
		route(
			Effect.fn("POST /api/renown/server-sync")(function* (c) {
				const database = yield* Database;
				const cache = yield* BootstrapCache;
				const gameServers = yield* requireGameServer(
					c,
					"Sync endpoint is not configured"
				);
				yield* requireJson(c, "Sync payload must be JSON");
				const sync = yield* decode(
					renownSyncPayloadSchema,
					yield* jsonBody(c),
					400,
					"Invalid sync payload"
				);
				if (!gameServers.isKnown(sync.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				const config = yield* readRenownConfig;
				const configuredContractGoals = new Map<string, number>(
					withClassMasteryContracts(config.contracts).flatMap((contract) => {
						if (!contract.id) {
							return [];
						}
						return [[contract.id, serverContractDefinition(contract).target]];
					})
				);
				const semanticError = validateRenownSyncSemantics(
					sync,
					configuredContractGoals
				);
				if (semanticError) {
					return yield* refuse(400, semanticError);
				}
				const now = yield* Clock.currentTimeMillis;
				if (Math.abs(now - Date.parse(sync.syncedAt)) > CLOCK_SKEW_MS) {
					return yield* refuse(
						409,
						"Sync timestamp is outside the accepted window"
					);
				}

				const displayName = `Steam ${sync.steamId.slice(-6)}`;
				const syncedAt = new Date(sync.syncedAt);

				/** Writes one leaderboard row for this player. */
				const rank = (
					filter: { mapId: string; mode: string; scope: string },
					unit: string,
					value: number
				) =>
					database.run((db) =>
						db.collection("renown_leaderboard_entries").updateOne(
							{ ...filter, steamId: sync.steamId },
							{
								$set: { displayName, unit, updatedAt: new Date(), value },
								$setOnInsert: { firstSeenAt: new Date() },
							},
							{ upsert: true }
						)
					);

				/** The value this player already holds on one leaderboard. */
				const ranked = (filter: {
					mapId: string;
					mode: string;
					scope: string;
				}) =>
					database
						.run((db) =>
							db
								.collection("renown_leaderboard_entries")
								.findOne({ ...filter, steamId: sync.steamId })
						)
						.pipe(
							Effect.map((entry) =>
								entry && typeof entry.value === "number"
									? entry.value
									: undefined
							)
						);

				yield* Effect.gen(function* () {
					yield* database.run((db) =>
						db
							.collection("renown_server_progress")
							.createIndex({ serverId: 1, steamId: 1 }, { unique: true })
					);
					const existing = yield* database.run((db) =>
						db
							.collection("renown_server_progress")
							.findOne(
								{ serverId: sync.serverId, steamId: sync.steamId },
								{ projection: { sequence: 1 } }
							)
					);
					if (
						existing &&
						typeof existing.sequence === "number" &&
						sync.sequence <= existing.sequence
					) {
						return yield* refuse(409, "Stale sync snapshot");
					}
					yield* database.run((db) =>
						db.collection("renown_server_progress").updateOne(
							{
								sequence: { $lt: sync.sequence },
								serverId: sync.serverId,
								steamId: sync.steamId,
							},
							{
								$set: {
									contracts: sync.contracts,
									// A plugin older than the field leaves the last
									// reported inventory in place.
									...(sync.inventory ? { inventory: sync.inventory } : {}),
									map: sync.map,
									mode: sync.mode,
									sequence: sync.sequence,
									stats: sync.stats,
									syncedAt,
									xp: sync.xp,
								},
								$setOnInsert: { firstSeenAt: new Date() },
							},
							{ upsert: true }
						)
					);

					yield* database.run((db) =>
						db
							.collection("renown_leaderboard_entries")
							.createIndex(
								{ mapId: 1, mode: 1, scope: 1, steamId: 1 },
								{ unique: true }
							)
					);
					yield* rank(
						{ mapId: "global", mode: "global", scope: "season" },
						"level",
						sync.xp.seasonPassLevel
					);
					yield* rank(
						{ mapId: "global", mode: "global", scope: "career" },
						"level",
						sync.xp.careerLevel
					);

					const run = sync.run;
					if (!run) {
						return;
					}
					yield* database.run(async (db) => {
						const sessions = db.collection("renown_run_sessions");
						await sessions.createIndex(
							{ runId: 1, serverId: 1, steamId: 1 },
							{ unique: true }
						);
						await sessions.updateOne(
							{
								runId: run.runId,
								serverId: sync.serverId,
								steamId: sync.steamId,
							},
							{
								$set: {
									completed: run.completed,
									displayName,
									ducksEarned: run.ducksEarned,
									durationSeconds: run.durationSeconds,
									map: sync.map,
									missionId: run.missionId,
									mode: sync.mode,
									playlistId: sync.playlistId ?? null,
									stars: run.stars,
									stats: sync.stats,
									syncedAt,
									wave: run.wave,
									waveStars: run.waveStars,
								},
								$setOnInsert: { firstSeenAt: new Date() },
							},
							{ upsert: true }
						);
					});

					// Blitz starts at a late wave, so its waves and clear times are
					// not comparable with full runs and stay off those leaderboards.
					if (sync.playlistId === "blitz") {
						return;
					}
					const waveBoard = { mapId: sync.map, mode: sync.mode, scope: "wave" };
					const bestWave = yield* ranked(waveBoard);
					if (bestWave === undefined || run.wave > bestWave) {
						yield* rank(waveBoard, "waves", run.wave);
					}
					if (run.completed) {
						const missionBoard = {
							mapId: sync.map,
							mode: sync.mode,
							scope: "mission",
						};
						const fastest = yield* ranked(missionBoard);
						if (fastest === undefined || run.durationSeconds < fastest) {
							yield* rank(missionBoard, "seconds", run.durationSeconds);
						}
					}
				}).pipe(orUnavailable("Could not persist sync payload"));

				// The coins this merc's numbers now earn. Each one is handed to a
				// game server once, and that server tells the merc and pays its
				// XP. A failure here never costs the merc the sync.
				const noNews = (): AchievementStrike[] => [];
				const achievements = yield* database
					.run((db) =>
						strikeAchievementCoins(
							db,
							{ serverId: sync.serverId, steamId: sync.steamId },
							achievementContractRules(config),
							new Date(now)
						)
					)
					.pipe(
						Effect.tapError(() =>
							Effect.logWarning("Renown could not strike achievement coins")
						),
						Effect.orElseSucceed(noNews),
						Effect.catchDefect(() => Effect.sync(noNews))
					);

				// Class mastery ranks this merc's contracts now earn, handed to a
				// game server once, which pays the XP and announces the title.
				const noRanks = (): MasteryStrike[] => [];
				const mastery = yield* database
					.run((db) =>
						strikeMasteryRanks(
							db,
							{ serverId: sync.serverId, steamId: sync.steamId },
							new Date(now)
						)
					)
					.pipe(
						Effect.tapError(() =>
							Effect.logWarning("Renown could not strike class mastery ranks")
						),
						Effect.orElseSucceed(noRanks),
						Effect.catchDefect(() => Effect.sync(noRanks))
					);

				yield* cache.invalidate;
				return c.json(
					{
						accepted: true,
						achievements,
						contracts: sync.contracts.length,
						mastery,
					},
					202
				);
			})
		)
	);
}
