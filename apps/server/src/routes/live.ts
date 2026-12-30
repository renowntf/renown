import {
	EVERY_AOT_ROUTE,
	type LiveMatch,
	type LiveMatchPlayer,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import type { Db } from "mongodb";

import type { StoredServerHeartbeat } from "../domain";
import { registerMemberCheck } from "../events/access";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireGameServer,
	requireJson,
	requireSession,
	route,
} from "../http";
import { softly } from "../lib/or-default";
import { liveAvatars } from "../live-avatars";
import { pushPresence } from "../live-presence-push";
import { settleArrivals } from "../party-arrivals";
import { mayPlay } from "../play-gate";
import { type LiveMatchReport, liveMatchReportSchema } from "../schemas";
import { readServerAccess } from "../server-access-store";
import { Database } from "../services/database";
import { Queue } from "../services/queue";
import { LIVE_EXPIRE_MS, pushWaveChange } from "../services/queue-wave";
import { findSteamIdForUser, readRenownConfig } from "../store";
import {
	forgetRadar,
	noteWatchList,
	radarOf,
	radarWatched,
	setRadarPublic,
} from "./live-radar";

// The live match board on the Play page. A game server reports its match
// every few seconds while mercs are on it; a signed-in player reads back the
// match they are in. Each player sees the squad's classes and scoreboard
// numbers, and only their own contracts and XP.

const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const COLLECTION = "renown_live_matches";

/** A report is accepted only when its clock is this close to the API's. */
const CLOCK_SKEW_MS = 300_000;

/**
 * How long a match stays readable after its last report. The page says the
 * signal is lost after 30 seconds, so this leaves time to show that before
 * the match drops off.
 */
export const LIVE_KEEP_MS = 120_000;

export type StoredLiveMatch = Omit<LiveMatchReport, "serverId" | "syncedAt"> & {
	_id: string;
	expiresAt: Date;
	/** Steam IDs of the mercs on the server, for the player lookup. Those
	 * still on the team screen or in spectator are in it too. */
	steamIds: string[];
	syncedAt: Date;
};

const MISSIONS = new Map(
	[...MVM_MISSIONS, ...WORKSHOP_MISSIONS].map((mission) => [
		mission.id,
		mission,
	])
);

/** The AOT routes, by their id and by their popfile's name. */
const AOT_BY_KEY = new Map(
	EVERY_AOT_ROUTE.flatMap((route) => [
		[route.id, route] as const,
		[route.popfile, route] as const,
	])
);

/**
 * A mission's name and difficulty, by its id. An Attack on Teufort server
 * names its route (or its popfile); one that names neither is still an
 * Attack on Teufort match, so the page never shows a blank title.
 */
export function missionOf(
	missionId: string,
	mode?: string
): {
	difficulty: string | null;
	name: string;
} {
	const mission = MISSIONS.get(missionId);
	// An Expedition (Raid, Escort and Gauntlet too) runs a map, not a named
	// mission: the map names it, once (#110).
	if (mode === "expedition") {
		return { difficulty: mission?.difficulty ?? null, name: "" };
	}
	if (mission) {
		return { difficulty: mission.difficulty, name: mission.name };
	}
	const route = AOT_BY_KEY.get(missionId);
	if (route) {
		return { difficulty: route.difficulty, name: route.label };
	}
	return {
		difficulty: null,
		name: mode === "aot" ? "Attack on Teufort" : "",
	};
}

// The real-time radar topic `live:<serverId>` is for the mercs in that match
// only (live-radar.ts): a merc may follow it while the server's last report
// has them on it. Everyone else watches `watch:<serverId>`, in real time.
registerMemberCheck("live", async (db, serverId, steamId) => {
	const match = await db
		.collection<StoredLiveMatch>(COLLECTION)
		.findOne({ _id: serverId });
	return (
		match !== null &&
		match.syncedAt instanceof Date &&
		Date.now() - match.syncedAt.getTime() <= LIVE_KEEP_MS &&
		Array.isArray(match.steamIds) &&
		match.steamIds.includes(steamId)
	);
});

/** What the public list shows of a match, to tell when it changed. */
function watchSummary(report: LiveMatchReport): string {
	const mercs = report.players.filter((player) => !player.bot).length;
	const { map, missionId, phase, runId, wave } = report;
	return [mercs, wave, phase, map, missionId, runId].join("|");
}

type ReportedPlayer = LiveMatchReport["players"][number];

/**
 * A reported player as the match keeps them: only contracts this season
 * knows, and a merc still joining (on the team screen or in spectator) with
 * no class, not alive and nothing earned, whatever the server sent.
 */
function storedPlayer(known: ReadonlySet<string>) {
	return (player: ReportedPlayer): ReportedPlayer => {
		if (player.team) {
			const {
				assists: _assists,
				classId: _classId,
				contracts: _contracts,
				haul: _haul,
				ready: _ready,
				xpEarned: _xpEarned,
				...joining
			} = player;
			return { ...joining, alive: false };
		}
		return player.contracts
			? {
					...player,
					contracts: player.contracts.filter((contract) =>
						known.has(contract.id)
					),
				}
			: player;
	};
}

/** A Steam avatar URL the page may show, or null. */
function avatar(image: unknown): string | null {
	return typeof image === "string" && image.startsWith("https://")
		? image
		: null;
}

/** The match a merc is in now, by their Steam ID, or null. */
export async function findLiveMatchOf(
	db: Db,
	steamId: string,
	now: number
): Promise<StoredLiveMatch | null> {
	return await db.collection<StoredLiveMatch>(COLLECTION).findOne(
		{
			steamIds: steamId,
			syncedAt: { $gte: new Date(now - LIVE_KEEP_MS) },
		},
		{ sort: { syncedAt: -1 } }
	);
}

/**
 * The board's view of a stored match for one signed-in player, or for
 * nobody in it (`steamId` null: the public watch page), which leaves out
 * every merc's own contracts, XP, haul and ping. `avatars` has the Steam pictures
 * known for the mercs, by Steam ID (live-avatars.ts); a picture is all of a
 * merc's Steam account the board ever gets.
 */
export function liveMatchFor(
	stored: StoredLiveMatch,
	steamId: string | null,
	avatarUrl: string | null,
	avatars: ReadonlyMap<string, string> = new Map()
): LiveMatch {
	const you =
		steamId === null
			? undefined
			: stored.players.find((player) => player.steamId === steamId);
	const mission = missionOf(stored.missionId, stored.mode);
	const players = stored.players.map(
		(player): LiveMatchPlayer => ({
			alive: player.alive,
			assists: player.assists ?? null,
			// Your own picture from your account, every other merc's from Steam.
			avatarUrl:
				(player === you ? avatarUrl : null) ??
				((!player.bot && player.steamId && avatars.get(player.steamId)) ||
					null),
			bot: player.bot,
			classId: player.classId ?? null,
			credits: player.credits,
			damage: player.damage,
			deaths: player.deaths ?? null,
			displayName: player.name?.trim() || (player.bot ? "Bot" : "Mercenary"),
			healing: player.healing,
			// The game's user ID: stable for the match and not the Steam ID.
			id: String(player.uid),
			isYou: player === you,
			kills: player.kills ?? null,
			// A merc's ping hints at where they live, so only the squad on
			// that server reads it, as on the game's own scoreboard.
			ping: you === undefined || player.bot ? null : (player.ping ?? null),
			// Between waves only, and only a person readies up.
			ready:
				stored.phase === "setup" && !player.bot ? (player.ready ?? null) : null,
			score: player.score ?? null,
			seasonLevel: player.seasonLevel ?? null,
			support: player.support,
			tankDamage: player.tankDamage,
			// Still on the team screen or in spectator: not playing yet.
			team: player.team ?? "merc",
		})
	);
	const people = players.filter((player) => !player.bot).length;
	return {
		aotSide: stored.aotSide ?? null,
		connectAddress: stored.connectAddress || null,
		contracts: (you?.contracts ?? []).map((contract) => ({
			id: contract.id,
			progress: contract.progress,
			startProgress: Math.min(contract.startProgress, contract.progress),
		})),
		difficulty: mission.difficulty,
		ducksEarned: stored.ducksEarned,
		extraction: stored.extraction
			? {
					closesAt:
						(stored.extraction.open && stored.extraction.closesAt) || null,
					inWaves: stored.extraction.open ? 0 : stored.extraction.inWaves,
					open: stored.extraction.open,
				}
			: null,
		// A haul is its owner's business, like their contracts and XP.
		haul: you?.haul ?? 0,
		mapId: stored.map,
		// Never raised by bots: they step out for a merc who joins.
		maxPlayers: Math.max(stored.maxPlayers, people),
		missionTitle: mission.name,
		mode: stored.mode,
		phase: stored.phase,
		playedSeconds: stored.playedSeconds ?? null,
		players,
		playlistId: stored.playlistId ?? null,
		robotsLeft: stored.robotsLeft ?? null,
		robotsTotal: stored.robotsTotal ?? null,
		serverId: stored._id,
		serverLabel: stored.label,
		startedAt: stored.startedAt,
		updatedAt: stored.syncedAt.toISOString(),
		wave: Math.max(1, stored.wave),
		waveStars: stored.waveStars,
		waveStartsAt:
			(stored.phase === "setup" ? stored.waveStartsAt : null) ?? null,
		waves: stored.waves ?? null,
		xpEarned: you?.xpEarned ?? 0,
	};
}

export function registerLiveRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/server-live",
		route(
			Effect.fn("POST /api/renown/server-live")(function* (c) {
				const database = yield* Database;
				const gameServers = yield* requireGameServer(
					c,
					"Live match endpoint is not configured"
				);
				yield* requireJson(c, "Live match payload must be JSON");
				const report = yield* decode(
					liveMatchReportSchema,
					yield* jsonBody(c),
					400,
					"Invalid live match payload"
				);
				if (!gameServers.isKnown(report.serverId)) {
					return yield* refuse(403, "Unknown sync server");
				}
				const now = yield* Clock.currentTimeMillis;
				const syncedAt = Date.parse(report.syncedAt);
				if (Math.abs(now - syncedAt) > CLOCK_SKEW_MS) {
					return yield* refuse(409, "Live match timestamp is not current");
				}
				// Whether anybody may watch the match (live-watch.ts). A failed
				// read counts as private.
				const isPublic = yield* database
					.run((db) => readServerAccess(db, report.serverId))
					.pipe(
						Effect.map((access) => !access.private),
						Effect.orElseSucceed(() => false)
					);
				setRadarPublic(report.serverId, isPublic);

				yield* Effect.gen(function* () {
					const steamIds = [
						...new Set(
							report.players.flatMap((player) =>
								!player.bot && player.steamId ? [player.steamId] : []
							)
						),
					];
					// The party answer's arrivals (party-arrivals.ts): a won or
					// another run ends the mission, and a merc missing from the
					// report left the server. It never fails the report.
					const settle = database
						.run((db) =>
							settleArrivals(
								db,
								{
									phase: report.phase,
									runId: report.runId,
									serverId: report.serverId,
									steamIds,
								},
								now
							)
						)
						.pipe(
							softly(
								"Renown could not settle the arrivals on a server",
								() => undefined
							)
						);
					const existing = yield* database.run((db) =>
						db
							.collection<StoredLiveMatch>(COLLECTION)
							.findOne(
								{ _id: report.serverId },
								{ projection: { phase: 1, steamIds: 1, syncedAt: 1 } }
							)
					);
					// Reports can arrive out of order. An older one never
					// replaces a newer one, nor ends its match.
					if (
						existing?.syncedAt instanceof Date &&
						existing.syncedAt.getTime() > syncedAt
					) {
						return yield* refuse(409, "Stale live match report");
					}
					// The last merc left: the match is over for the website.
					if (!report.players.some((player) => !player.bot)) {
						forgetRadar(report.serverId);
						yield* database.run((db) =>
							db
								.collection<StoredLiveMatch>(COLLECTION)
								.deleteOne({ _id: report.serverId })
						);
						pushPresence(report.serverId, existing?.steamIds, []);
						pushWaveChange(existing, null);
						noteWatchList(report.serverId, null);
						yield* settle;
						return;
					}
					// Only contracts this season knows reach the page.
					const config = yield* readRenownConfig;
					const known = new Set(
						config.contracts.flatMap((contract) =>
							contract.id ? [contract.id] : []
						)
					);
					const { serverId, syncedAt: _syncedAt, ...rest } = report;
					const stored: StoredLiveMatch = {
						...rest,
						_id: serverId,
						expiresAt: new Date(now + LIVE_EXPIRE_MS),
						players: report.players.map(storedPlayer(known)),
						steamIds,
						syncedAt: new Date(syncedAt),
					};
					yield* database.run((db) =>
						db
							.collection<StoredLiveMatch>(COLLECTION)
							.replaceOne({ _id: serverId }, stored, { upsert: true })
					);
					noteWatchList(serverId, isPublic ? watchSummary(report) : null);
					pushPresence(serverId, existing?.steamIds, steamIds);
					pushWaveChange(existing, stored);
					yield* settle;
					// A queued merc who joined straight from the game leaves the
					// queue. It never fails the report.
					yield* (yield* Queue)
						.onServer(serverId, steamIds)
						.pipe(
							softly(
								"Renown could not check the queue for the mercs on a server",
								() => undefined
							)
						);
				}).pipe(orUnavailable("Could not store live match"));

				// `radar`: somebody watches the match, so the server sends where
				// its mercs stand (live-radar.ts).
				return c.json(
					{ accepted: true, radar: radarWatched(report.serverId) },
					202
				);
			})
		)
	);

	// The match the signed-in player is in, or { match: null }.
	app.get(
		"/api/renown/live",
		route(
			Effect.fn("GET /api/renown/live")(function* (c) {
				const database = yield* Database;
				const session = yield* requireSession(c, PRIVATE);
				const match = yield* Effect.gen(function* () {
					const steamId = yield* findSteamIdForUser(session.user.id);
					if (!steamId) {
						return null;
					}
					const now = yield* Clock.currentTimeMillis;
					const stored = yield* database.run((db) =>
						findLiveMatchOf(db, steamId, now)
					);
					if (!stored) {
						return null;
					}
					// Where the server runs and how to time its ping, from its
					// heartbeat. A failed read leaves them out.
					const where = yield* database
						.run((db) =>
							db
								.collection<StoredServerHeartbeat>("renown_server_heartbeats")
								.findOne(
									{ serverId: stored._id },
									{ projection: { location: 1, pingUrl: 1 } }
								)
						)
						.pipe(Effect.orElseSucceed(() => null));
					// Only a public match has a watch page. A failed read: private.
					const watchable = yield* database
						.run(
							async (db) => !(await readServerAccess(db, stored._id)).private
						)
						.pipe(Effect.orElseSucceed(() => false));
					return {
						...liveMatchFor(
							stored,
							steamId,
							avatar(session.user.image),
							liveAvatars(stored.steamIds, now)
						),
						location: where?.location ?? null,
						pingUrl: where?.pingUrl ?? null,
						radar: radarOf(stored._id, stored.map, now),
						serverTime: new Date(now).toISOString(),
						watchable,
					};
				}).pipe(orUnavailable("Could not read the live match"));
				// No link to bring friends in by before the servers open.
				return c.json(
					{
						match:
							match && !mayPlay(session)
								? { ...match, connectAddress: null }
								: match,
					},
					200,
					PRIVATE
				);
			})
		)
	);
}
