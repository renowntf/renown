import { env } from "@renown/env/server";
import {
	DEFAULT_RUNS,
	DEFAULT_STATS,
	getPlaylistNextMap,
	getPlaylistStates,
	getPortalSnapshot,
	isPlaylistId,
	MODIFIERS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import {
	playerProgressionFromProgress,
	playerStatsFromProgress,
	profileFromProgress,
	storedRunStats,
} from "../domain";
import {
	type AppEnv,
	decode,
	orUnavailable,
	refuse,
	requireSession,
	route,
} from "../http";
import { readClassMastery } from "../mastery-store";
import { mayPlay, playIsOpen, withoutConnectAddress } from "../play-gate";
import { applyServerOrder } from "../server-orders";
import {
	leaderboardQuerySchema,
	matchQuerySchema,
	playlistServerQuerySchema,
} from "../schemas";
import { Auth } from "../services/auth";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import { GameServers } from "../services/game-servers";
import {
	findLatestServerProgress,
	findSteamIdForUser,
	readActivityServers,
	readLeaderboardEntries,
	readPortalPersonal,
	readRecentRuns,
	readRenownConfig,
} from "../store";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

/** Public and signed-in reads behind the web portal and the game plugin. */
export function registerPortalRoutes(app: Hono<AppEnv>): void {
	// Public portal data in one request: rotation, live servers, leaderboards
	// and recent matches. It ignores the session on purpose, so it is safe to
	// cache.
	app.get(
		"/api/renown/bootstrap",
		route(
			Effect.fn("GET /api/renown/bootstrap")(function* (c) {
				const cache = yield* BootstrapCache;
				return c.json(yield* cache.read, 200, {
					"Cache-Control": "public, max-age=10, stale-while-revalidate=30",
				});
			})
		)
	);

	// The signed-in player's own progression. Never cached.
	app.get(
		"/api/renown/me",
		route(
			Effect.fn("GET /api/renown/me")(function* (c) {
				const session = yield* requireSession(c, PRIVATE);
				return c.json(
					yield* readPortalPersonal(session.user.id, session.user.name),
					200,
					PRIVATE
				);
			})
		)
	);

	app.get(
		"/api/renown/portal",
		route(
			Effect.fn("GET /api/renown/portal")(function* (c) {
				const auth = yield* Auth;
				const config = yield* readRenownConfig;
				const now = yield* Clock.currentTimeMillis;
				const baseSnapshot = {
					...getPortalSnapshot(new Date(now), config),
					webSpellPurchases: env.RENOWN_WEB_SPELL_PURCHASES === "on",
				};
				let snapshot = baseSnapshot;
				const session = yield* auth.session(c.req.raw.headers);
				if (session) {
					const steamId = yield* findSteamIdForUser(session.user.id);
					const latest = steamId
						? yield* findLatestServerProgress(steamId)
						: undefined;
					snapshot = {
						...baseSnapshot,
						defaultStats: latest
							? playerStatsFromProgress(latest)
							: baseSnapshot.defaultStats,
						profile: profileFromProgress(
							latest,
							session.user.name,
							baseSnapshot.profile,
							now
						),
						progression: latest
							? playerProgressionFromProgress(
									latest,
									baseSnapshot.season.passLevels
								)
							: baseSnapshot.progression,
					};
					if (steamId) {
						// Class mastery ranks. A failed read leaves them out, and the
						// site shows every class unranked.
						const database = yield* Database;
						const mastery = yield* database
							.run((db) => readClassMastery(db, steamId))
							.pipe(Effect.orElseSucceed(() => undefined));
						if (mastery) {
							snapshot = { ...snapshot, classMastery: mastery.classMastery };
						}
					}
				}
				const rows = yield* readRecentRuns(12);
				const recentRuns = rows.length > 0 ? rows : snapshot.recentRuns;
				// A signed-in answer holds that player's progression, so a shared
				// cache must never store it.
				return c.json({ ...snapshot, recentRuns }, 200, {
					"Cache-Control": session
						? "private, no-store"
						: "public, max-age=30, stale-while-revalidate=60",
					Vary: "Cookie",
				});
			})
		)
	);

	// The playlist schedule: every playlist's current and next window. Public
	// and identical for every visitor, so shared caches may hold it briefly.
	app.get(
		"/api/renown/playlists",
		route(
			Effect.fn("GET /api/renown/playlists")(function* (c) {
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				return c.json(
					{
						generatedAt: now.toISOString(),
						modifiers: MODIFIERS,
						playlists: getPlaylistStates(now, config),
					},
					200,
					{ "Cache-Control": "public, max-age=30, stale-while-revalidate=60" }
				);
			})
		)
	);

	// What a game server on a playlist should run now and load next. The plugin
	// calls it at every map start with its current map and popfile. Public: it
	// only exposes the schedule. A game server that names itself and sends the
	// sync token also gets the mission the queue ordered from it: until it
	// runs that mission, its map counts as out of the window and the ordered
	// mission is what comes next, so an empty server loads it at once.
	app.get(
		"/api/renown/playlists/:playlistId/server",
		route(
			Effect.fn("GET /api/renown/playlists/:playlistId/server")(function* (c) {
				const playlistId = c.req.param("playlistId");
				const query = yield* decode(
					playlistServerQuerySchema,
					{ map: c.req.query("map"), popfile: c.req.query("popfile") },
					400,
					"Invalid playlist server query"
				);
				const config = yield* readRenownConfig;
				const now = new Date(yield* Clock.currentTimeMillis);
				if (!isPlaylistId(playlistId)) {
					return yield* refuse(404, "Unknown playlist");
				}
				const state = getPlaylistStates(now, config).find(
					(entry) => entry.playlist.id === playlistId
				);
				if (!state) {
					return yield* refuse(404, "Unknown playlist");
				}
				const map = query.map || null;
				const popfile = query.popfile || null;
				const entries = state.current.entries;
				const current =
					(popfile
						? entries.find((entry) => entry.popfile === popfile)
						: undefined) ??
					(map ? entries.find((entry) => entry.mapId === map) : undefined);
				const scheduled = getPlaylistNextMap(
					playlistId,
					now,
					{
						mapId: current?.mapId ?? map,
						popfile: current?.popfile ?? popfile,
					},
					config
				);
				const serverId = c.req.query("serverId") ?? "";
				const gameServers = yield* GameServers;
				// A failed read of the order leaves the usual rotation.
				const ordered =
					gameServers.isKnown(serverId) &&
					gameServers.authorizes(c.req.header("authorization"))
						? yield* applyServerOrder(
								serverId,
								playlistId,
								entries,
								current
							).pipe(Effect.orElseSucceed(() => undefined))
						: undefined;
				const next = ordered?.next
					? { ...scheduled, entry: ordered.next }
					: scheduled;
				const endsAt = Date.parse(state.current.endsAt);
				return c.json(
					{
						inWindow: Boolean(current) && ordered?.loaded !== false,
						mode: current?.mode ?? state.playlist.mode,
						modifierCsv: state.current.modifiers.join(","),
						modifiers: state.current.modifiers,
						next: {
							mapId: next.entry.mapId,
							mode: next.entry.mode,
							popfile: next.entry.popfile,
							startWave: next.entry.startWave,
							title: next.entry.title,
							// Set for a Steam Workshop map: the game server
							// loads it by this id, not by a file in maps/.
							workshopId: next.entry.workshopId,
						},
						playlistId,
						popfile: current?.popfile ?? null,
						startWave: current?.startWave ?? 1,
						title: current?.title ?? null,
						windowEndsAt: state.current.endsAt,
						windowEndsInSeconds: Math.max(
							0,
							Math.round((endsAt - now.getTime()) / 1000)
						),
						xpMultiplier: next.xpMultiplier,
					},
					200,
					{ "Cache-Control": "no-store" }
				);
			})
		)
	);

	app.get(
		"/api/renown/leaderboards",
		route(
			Effect.fn("GET /api/renown/leaderboards")(function* (c) {
				const query = yield* decode(
					leaderboardQuerySchema,
					{
						map: c.req.query("map"),
						mode: c.req.query("mode"),
						scope: c.req.query("scope"),
					},
					400,
					"Invalid leaderboard query"
				);
				const filter: Record<string, string> = {};
				if (query.map) {
					filter.mapId = query.map;
				}
				if (query.mode) {
					filter.mode = query.mode;
				}
				return c.json({
					entries: yield* readLeaderboardEntries(query.scope, filter),
					scope: query.scope,
				});
			})
		)
	);

	app.get(
		"/api/renown/activity",
		route(
			Effect.fn("GET /api/renown/activity")(function* (c) {
				const servers = yield* readActivityServers;
				if (playIsOpen()) {
					return c.json({ servers });
				}
				// Before the servers open, only an admin gets the addresses to
				// join by. That answer must not reach anyone else from a cache.
				const auth = yield* Auth;
				const session = yield* auth.session(c.req.raw.headers);
				return c.json(
					{
						servers: mayPlay(session)
							? servers
							: withoutConnectAddress(servers),
					},
					200,
					{ ...PRIVATE, Vary: "Cookie" }
				);
			})
		)
	);

	app.get(
		"/api/renown/runs",
		route(
			Effect.fn("GET /api/renown/runs")(function* (c) {
				const database = yield* Database;
				const rows = yield* database
					.run((db) =>
						db
							.collection("renown_run_sessions")
							.find({})
							.sort({ syncedAt: -1 })
							.limit(50)
							.toArray()
					)
					// An empty response is truthful while the match collection is
					// unavailable.
					.pipe(Effect.orElseSucceed(() => []));
				const sessions = rows.map((row) => ({
					completed: row.completed === true,
					displayName:
						typeof row.displayName === "string"
							? row.displayName
							: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
					ducksEarned:
						typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
					durationSeconds:
						typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
					id:
						typeof row.runId === "string"
							? `${row.runId}-${row.steamId}`
							: String(row._id),
					mapId: typeof row.map === "string" ? row.map : "unknown",
					mission: typeof row.missionId === "string" ? row.missionId : "run",
					mode: row.mode,
					serverLabel:
						typeof row.serverId === "string" ? row.serverId : "Renown server",
					stars: typeof row.stars === "number" ? row.stars : 0,
					stats: storedRunStats(row.stats),
					wave: typeof row.wave === "number" ? row.wave : 0,
					waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
				}));
				return c.json({
					sessions: sessions.length > 0 ? sessions : DEFAULT_RUNS,
				});
			})
		)
	);

	app.get(
		"/api/renown/match",
		route(
			Effect.fn("GET /api/renown/match")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c);
				const query = yield* decode(
					matchQuerySchema,
					{ runId: c.req.query("runId") },
					400,
					"Invalid match"
				);
				const steamId = yield* findSteamIdForUser(session.user.id);
				if (!steamId) {
					return yield* refuse(409, "Steam account required");
				}
				return yield* Effect.gen(function* () {
					const rows = yield* database.run((db) =>
						db
							.collection("renown_run_sessions")
							.find({ runId: query.runId, steamId })
							.sort({ syncedAt: -1 })
							.limit(1)
							.toArray()
					);
					const row = rows[0];
					if (!row) {
						return yield* refuse(404, "Match record not found");
					}
					const latest = yield* findLatestServerProgress(steamId);
					const stats =
						storedRunStats(row.stats) ??
						(latest ? playerStatsFromProgress(latest) : DEFAULT_STATS);
					const mode = ["rift", "expedition", "aot"].includes(row.mode)
						? (row.mode as "rift" | "expedition" | "aot")
						: "rift";
					return c.json(
						{
							run: {
								completed: row.completed === true,
								displayName:
									typeof row.displayName === "string"
										? row.displayName
										: session.user.name,
								ducksEarned:
									typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
								durationSeconds:
									typeof row.durationSeconds === "number"
										? row.durationSeconds
										: 0,
								id: `${query.runId}-${steamId}`,
								mapId: typeof row.map === "string" ? row.map : "unknown",
								mission:
									typeof row.missionId === "string"
										? row.missionId
										: "Operation",
								mode,
								serverLabel:
									typeof row.serverId === "string"
										? row.serverId
										: "Renown server",
								stars: typeof row.stars === "number" ? row.stars : 0,
								stats,
								wave: typeof row.wave === "number" ? row.wave : 0,
								waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
							},
							stats,
						},
						200,
						PRIVATE
					);
				}).pipe(orUnavailable("Could not read match record"));
			})
		)
	);
}
