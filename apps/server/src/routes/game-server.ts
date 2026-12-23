import {
	birthdayConfig,
	effectiveTunables,
	pluginTunables,
	SPELL_SHOP_ITEMS,
	withTunedBounties,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { noteMercRegistered } from "../auto-register";
import { tfPartyOn } from "../birthday-store";
import { type StoredSpellLoadout, serverContractDefinition } from "../domain";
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
import { motdTicketRequestSchema, playerConfigQuerySchema } from "../schemas";
import { Database } from "../services/database";
import { PostMatch } from "../services/post-match";
import { Queue } from "../services/queue";
import { activeSeasonTheme, gameServerContracts } from "../smissmas-store";
import { noteMercJoined } from "../steam-loadout-cache";
import { pushRunEnded } from "../queue-push";
import { readRenownConfig } from "../store";
import { seasonInForce } from "../tunables-store";
import { playerBarsConfig } from "./game-server-bars";
import { registerHeartbeatRoute } from "./game-server-heartbeat";
import { NO_STORE } from "./game-server-shared";
import { registerServerSyncRoute } from "./game-server-sync";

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
 * server ID from the allow-list. The heartbeat (game-server-heartbeat.ts)
 * and the sync (game-server-sync.ts) live in their own modules.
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
				const now = new Date(yield* Clock.currentTimeMillis);
				const values = effectiveTunables(config);
				return c.json(
					{
						// With the Smissmas contracts while the season wears winter,
						// and the robot bounties as Admin tuned them.
						contracts: withTunedBounties(
							gameServerContracts(config, now),
							values
						).map(serverContractDefinition),
						// Team Fortress's birthday: the game server sets tf_birthday
						// by this mode ("auto" goes by the date on its own clock).
						birthdays: {
							enabled: birthdayConfig(config).enabled,
							tfParty: birthdayConfig(config).enabled
								? birthdayConfig(config).tfParty
								: "off",
							tfPartyOn: tfPartyOn(birthdayConfig(config), now),
						},
						operation: config.operation,
						season: seasonInForce(config, now),
						// The holiday dress of the season in force ("winter" is
						// Smissmas): the plugin's robots wear it.
						theme: activeSeasonTheme(config, now).theme,
						// Admin's game server rules, applied over the cvars (`set`
						// lists the ones an admin set; tunables.ts PluginTunables).
						tunables: pluginTunables(values, config.tunables, now),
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
						currency: c.req.query("currency"),
						serverId: c.req.query("serverId"),
						shards: c.req.query("shards"),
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
				// A join reads the merc's Steam loadout in the background, at
				// most once in six hours (steam-loadout-cache.ts).
				const joinedAt = yield* Clock.currentTimeMillis;
				yield* database
					.run(async (db) => noteMercJoined(db, query.steamId, joinedAt))
					.pipe(Effect.ignore);
				// Registered with Renown on joining: no sign-in on the site first.
				yield* database
					.run(async (db) => noteMercRegistered(db, query.steamId, joinedAt))
					.pipe(Effect.ignore);
				// A plugin that spends Australium bars (#178): its bars, its
				// spells, and the one conversion of the old spell balance it
				// sends. The answer below stays as it was for an older plugin.
				if (query.currency === "bars") {
					const now = new Date(joinedAt);
					const config = yield* database
						.run((db) =>
							playerBarsConfig(
								db,
								query.steamId,
								{
									knownServers: gameServers.ids(),
									serverId: query.serverId,
									shards: query.shards ?? 0,
								},
								now
							)
						)
						.pipe(orUnavailable("Could not read player config"));
					return c.json(config, 200, NO_STORE);
				}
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

				// The end screen of a run opens when the run ended, for every
				// merc there: post-match starts (auto-queue, the lobby group).
				// A failure here must not cost the merc their end screen.
				if (request.purpose === "match" && request.runId) {
					const ended = yield* (yield* PostMatch)
						.runEnded({
							runId: request.runId,
							serverId: request.serverId,
							steamId: request.steamId,
						})
						.pipe(
							Effect.catchTag("DatabaseError", (error) =>
								Effect.logWarning(
									"Post-match did not start",
									error.cause
								).pipe(Effect.as<readonly string[]>([request.steamId]))
							)
						);
					// Each merc's open site shows it at once (queue-push.ts).
					for (const steamId of ended) {
						pushRunEnded(steamId);
					}
				}

				return c.json({ ticket }, 201, NO_STORE);
			})
		)
	);

	registerHeartbeatRoute(app);
	registerServerSyncRoute(app);
}
