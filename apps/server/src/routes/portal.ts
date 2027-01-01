import { env } from "@renown/env/server";
import {
	contractProgressFromReport,
	getPortalSnapshot,
	NO_CONTRACT_PROGRESS,
	type RenownAdminConfig,
	withContractProgress,
	withoutContractProgress,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { achievementContractRules } from "../achievement-store";
import { clearedMissions, readClearedRuns } from "../cleared-missions";
import { readServerRows } from "../contract-share";
import {
	playerProgressionFromProgress,
	playerStatsFromProgress,
	profileFromProgress,
} from "../domain";
import { type AppEnv, requireSession, route } from "../http";
import { readClassMastery } from "../mastery-store";
import { readOwnProgress, xpSeason } from "../own-progress";
import { mayPlay, playIsOpen, withoutConnectAddress } from "../play-gate";
import { runningContracts } from "../running-contracts";
import { completedContracts, readSeasonMedals } from "../season-medals";
import { Auth } from "../services/auth";
import { BootstrapCache } from "../services/bootstrap-cache";
import { Database } from "../services/database";
import {
	readSmissmasStamps,
	withSeasonHolidayContracts,
} from "../smissmas-store";
import {
	findSteamIdForUser,
	readActivityServers,
	readPortalPersonal,
	readRecentRuns,
	readRenownConfig,
} from "../store";
import { PRIVATE, PUBLIC_BRIEF } from "./portal-headers";
import { registerLeaderboardRoute } from "./portal-leaderboards";
import { registerPlaylistRoutes } from "./portal-playlists";
import { registerRunRoutes } from "./portal-runs";

/**
 * The signed-in merc's own reads for the portal, side by side: their progress
 * with all their XP (own-progress.ts), each contract's best count on any of
 * their game servers, their class mastery ranks, and the cleared missions,
 * season medals and Smissmas stamps of their Collector's Book. A failed
 * mastery read leaves the ranks out, and the site shows every class unranked.
 * A failed read of the finished runs, the medals or the stamps leaves those
 * out.
 */
const readPortalOwn = Effect.fn("readPortalOwn")(function* (
	steamId: string | undefined,
	config: RenownAdminConfig,
	nowMs: number
) {
	const database = yield* Database;
	const { missionOf, seasonIds } = achievementContractRules(config);
	const [latest, mastery, rows, stamps, medals, runs] = yield* Effect.all(
		[
			steamId
				? readOwnProgress(steamId, config, nowMs)
				: Effect.succeed(undefined),
			steamId
				? database
						.run((db) => readClassMastery(db, steamId))
						.pipe(Effect.orElseSucceed(() => undefined))
				: Effect.succeed(undefined),
			// Each contract's best count on any of the merc's game servers
			// (running-contracts.ts), not only the last one they played on.
			steamId
				? database
						.run((db) => readServerRows(db, steamId))
						.pipe(Effect.orElseSucceed(() => undefined))
				: Effect.succeed(undefined),
			steamId
				? database
						.run((db) => readSmissmasStamps(db, steamId))
						.pipe(Effect.orElseSucceed(() => undefined))
				: Effect.succeed(undefined),
			steamId
				? database
						.run((db) => readSeasonMedals(db, steamId, seasonIds))
						.pipe(Effect.orElseSucceed(() => undefined))
				: Effect.succeed(undefined),
			steamId
				? database
						.run((db) => readClearedRuns(db, steamId))
						.pipe(Effect.orElseSucceed(() => undefined))
				: Effect.succeed(undefined),
		],
		{ concurrency: "unbounded" }
	);
	return {
		book: {
			...(runs
				? {
						clearedMissions: [
							...clearedMissions(
								runs,
								(rows ?? []).flatMap((row) => completedContracts(row)),
								missionOf
							),
						],
					}
				: {}),
			...(medals ? { seasonMedals: medals } : {}),
			...(stamps ? { smissmasStamps: stamps } : {}),
		},
		contracts: runningContracts(
			rows ?? (latest ? [latest] : []),
			config,
			new Date(nowMs)
		),
		latest,
		mastery: mastery ? { classMastery: mastery.classMastery } : {},
	};
});

/**
 * Public and signed-in reads behind the web portal and the game plugin. The
 * playlists (portal-playlists.ts), leaderboards (portal-leaderboards.ts) and
 * runs (portal-runs.ts) live in their own modules.
 */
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
					// The season board carries the Smissmas contracts while it snows.
					...withSeasonHolidayContracts(
						getPortalSnapshot(new Date(now), config),
						config,
						new Date(now)
					),
					webSpellPurchases: env.RENOWN_WEB_SPELL_PURCHASES === "on",
				};
				let snapshot = baseSnapshot;
				// Contract progress is the caller's own: the best count any of
				// their game servers reported, else 0 on every contract (a new
				// account).
				let contractProgress = NO_CONTRACT_PROGRESS;
				const session = yield* auth.session(c.req.raw.headers);
				if (session) {
					const steamId = yield* findSteamIdForUser(session.user.id);
					const { book, contracts, latest, mastery } = yield* readPortalOwn(
						steamId,
						config,
						now
					);
					contractProgress = contractProgressFromReport(contracts);
					snapshot = {
						...baseSnapshot,
						...mastery,
						...book,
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
									baseSnapshot.season.passLevels,
									// Seasons that keep their XP: every season's counts.
									xpSeason(config, new Date(now)) ??
										latest.seasonNumber ??
										baseSnapshot.season.number
								)
							: baseSnapshot.progression,
					};
				}
				const rows = yield* readRecentRuns(12);
				const recentRuns = rows.length > 0 ? rows : snapshot.recentRuns;
				// A visitor has no progress, so their contracts carry no progress
				// field. A signed-in answer holds that player's progression, so a
				// shared cache must never store it.
				return c.json(
					{
						...(session
							? withContractProgress(snapshot, contractProgress)
							: withoutContractProgress(snapshot)),
						recentRuns,
					},
					200,
					{
						...(session ? PRIVATE : PUBLIC_BRIEF),
						Vary: "Cookie",
					}
				);
			})
		)
	);

	registerPlaylistRoutes(app);
	registerLeaderboardRoute(app);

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

	registerRunRoutes(app);
}
