import { env } from "@renown/env/server";
import type {
	LeaderboardEntry,
	PortalBootstrap,
	PortalPersonal,
	ProfileSnapshot,
	RenownAdminConfig,
} from "@renown/game-data";
import {
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_LEADERBOARDS,
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_SEASON,
	DEFAULT_STATS,
	getPortalSnapshot,
	isPlaylistId,
	withWorkshopContracts,
} from "@renown/game-data";
import { Clock, Effect } from "effect";

import {
	nonNegativeNumber,
	type PublicActivityServer,
	type PublicRunSession,
	playerProgressionFromProgress,
	playerStatsFromProgress,
	profileFromProgress,
	publicLeaderboardEntry,
	publicRunSession,
	type StoredLeaderboardEntry,
	type StoredRenownConfig,
	type StoredServerHeartbeat,
	type StoredServerProgress,
	type StoredSpellLoadout,
} from "./domain";
import { LOADOUT_COLLECTION } from "./loadout-store";
import { playIsOpen, withoutConnectAddress } from "./play-gate";
import { adminConfigSchema, type LeaderboardScope } from "./schemas";
import { Database } from "./services/database";

// Reads shared by several routes. A read that feeds a public page recovers
// from a database failure with its default, so the portal still renders.

const STEAM_ID_PATTERN = /^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/;

/**
 * Answers with a default when a read cannot finish: the database failed, or
 * a stored document broke the code that reads it.
 */
function orDefault<B>(fallback: () => B) {
	return <A, E, R>(
		self: Effect.Effect<A, E, R>
	): Effect.Effect<A | B, never, R> =>
		self.pipe(
			Effect.orElseSucceed(fallback),
			Effect.catchDefect(() => Effect.sync(fallback))
		);
}

/** A server or player counts as online for this long after its last report. */
export const ONLINE_WINDOW_MS = 180_000;

export type StoredProfile = {
	_id: string;
	badges?: string[];
	ownedSpellItems?: string[];
	spellShards?: number;
	statDisplays?: ProfileSnapshot["statDisplays"];
};

function configFromStored(stored: StoredRenownConfig): RenownAdminConfig {
	const {
		_id: _ignoredId,
		seedVersion: _ignoredSeed,
		updatedAt: _ignoredAt,
		...config
	} = stored;
	const parsed = adminConfigSchema.safeParse(config);
	if (!parsed.success) {
		return DEFAULT_ADMIN_CONFIG;
	}
	const enabledMapIds =
		parsed.data.enabledMapIds.length > 0
			? parsed.data.enabledMapIds
			: DEFAULT_ADMIN_CONFIG.enabledMapIds;
	const enabledMissionIds =
		parsed.data.enabledMissionIds.length > 0
			? parsed.data.enabledMissionIds
			: DEFAULT_ADMIN_CONFIG.enabledMissionIds;
	return {
		...DEFAULT_ADMIN_CONFIG,
		...parsed.data,
		// A Workshop mission that is switched on brings its contract, so game
		// servers track it and the sync check knows it.
		contracts: withWorkshopContracts(
			parsed.data.contracts.length > 0
				? parsed.data.contracts
				: DEFAULT_ADMIN_CONFIG.contracts,
			enabledMapIds,
			enabledMissionIds
		),
		duckPassRewards:
			parsed.data.duckPassRewards.length > 0
				? parsed.data.duckPassRewards
				: DEFAULT_ADMIN_CONFIG.duckPassRewards,
		enabledAotRouteIds:
			parsed.data.enabledAotRouteIds.length > 0
				? parsed.data.enabledAotRouteIds
				: DEFAULT_ADMIN_CONFIG.enabledAotRouteIds,
		enabledMapIds,
		enabledMissionIds,
		masteryContracts:
			parsed.data.masteryContracts.length > 0
				? parsed.data.masteryContracts
				: DEFAULT_ADMIN_CONFIG.masteryContracts,
		seasonContracts:
			parsed.data.seasonContracts.length > 0
				? parsed.data.seasonContracts
				: DEFAULT_ADMIN_CONFIG.seasonContracts,
		seasonPassRewards:
			parsed.data.seasonPassRewards.length > 0
				? parsed.data.seasonPassRewards
				: DEFAULT_ADMIN_CONFIG.seasonPassRewards,
	};
}

/** The admin configuration, or the defaults when none is stored or readable. */
export const readRenownConfig = Effect.gen(function* () {
	const database = yield* Database;
	const stored = yield* database.run((db) =>
		db
			.collection<StoredRenownConfig>("renown_game_config")
			.findOne({ _id: "current" })
	);
	return stored ? configFromStored(stored) : DEFAULT_ADMIN_CONFIG;
}).pipe(orDefault(() => DEFAULT_ADMIN_CONFIG));

/** The Steam ID linked to an account. Email-only accounts have none. */
export const findSteamIdForUser = Effect.fn("findSteamIdForUser")(
	function* (userId: string) {
		const database = yield* Database;
		const account = yield* database.run((db) =>
			db
				.collection<{
					accountId?: string;
					providerId?: string;
					userId?: string;
				}>("account")
				.findOne({ providerId: "steam", userId })
		);
		return account?.providerId === "steam" &&
			typeof account.accountId === "string" &&
			STEAM_ID_PATTERN.test(account.accountId)
			? account.accountId
			: undefined;
	},
	orDefault((): string | undefined => undefined)
);

/** The newest progress snapshot any game server reported for a player. */
export const findLatestServerProgress = Effect.fn("findLatestServerProgress")(
	function* (steamId: string) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection<StoredServerProgress>("renown_server_progress")
				.find({ steamId })
				.sort({ syncedAt: -1 })
				.limit(1)
				.toArray()
		);
		return rows[0];
	}
);

/** The latest matches. Empty until a server reports a real one. */
export const readRecentRuns = Effect.fn("readRecentRuns")(
	function* (limit: number) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection("renown_run_sessions")
				.find({})
				.sort({ syncedAt: -1 })
				.limit(limit)
				.toArray()
		);
		return rows.map((row): PublicRunSession => publicRunSession(row));
	},
	orDefault((): readonly PublicRunSession[] => [])
);

/** The top 50 of one leaderboard, or the defaults when it is empty. */
export const readLeaderboardEntries = Effect.fn("readLeaderboardEntries")(
	function* (
		scope: LeaderboardScope,
		filter: Readonly<Record<string, string>> = {}
	) {
		const database = yield* Database;
		// A Mission record is a clear time, so the fastest one leads. Every
		// other scope ranks the highest value first. The older record wins a tie.
		const sortDirection = scope === "mission" ? 1 : -1;
		// Public portal data must still render while Mongo is unavailable.
		const entries = yield* database
			.run((db) =>
				db
					.collection<StoredLeaderboardEntry>("renown_leaderboard_entries")
					.find({ scope, ...filter })
					.sort({ value: sortDirection, updatedAt: 1 })
					.limit(50)
					.toArray()
			)
			.pipe(
				Effect.map((rows) =>
					rows.reduce<LeaderboardEntry[]>((result, row) => {
						const entry = publicLeaderboardEntry(row, result.length + 1);
						if (entry) {
							result.push(entry);
						}
						return result;
					}, [])
				),
				orDefault((): LeaderboardEntry[] => [])
			);
		return entries.length > 0 ? entries : DEFAULT_LEADERBOARDS[scope];
	}
);

function groupActivity(
	heartbeats: readonly StoredServerHeartbeat[],
	rows: readonly StoredServerProgress[]
): PublicActivityServer[] {
	const heartbeatServers = new Set(
		heartbeats.map((heartbeat) => heartbeat.serverId)
	);
	const grouped = new Map<string, PublicActivityServer>();
	for (const heartbeat of heartbeats) {
		grouped.set(heartbeat.serverId, {
			connectAddress: heartbeat.connectAddress,
			id: heartbeat.serverId,
			label: heartbeat.label,
			mapId: heartbeat.map,
			maxPlayers: heartbeat.maxPlayers,
			members: [],
			mission: heartbeat.missionId || "Operation in progress",
			mode: heartbeat.mode,
			players: heartbeat.players,
			status: heartbeat.status,
			...(isPlaylistId(heartbeat.playlistId)
				? { playlistId: heartbeat.playlistId }
				: {}),
		});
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
		const current = grouped.get(row.serverId) ?? {
			connectAddress: null,
			id: row.serverId,
			label: row.serverId,
			mapId: row.map,
			maxPlayers: 10,
			members: [],
			mission: row.mode === "rift" ? "Mission in progress" : "Run in progress",
			mode: row.mode,
			players: 0,
			status: "live",
		};
		if (!heartbeatServers.has(row.serverId)) {
			current.players += 1;
		}
		if (typeof row.steamId === "string") {
			const displayName = `Steam ${row.steamId.slice(-6)}`;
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
	const cutoff = new Date((yield* Clock.currentTimeMillis) - ONLINE_WINDOW_MS);
	const [heartbeats, rows] = yield* Effect.all(
		[
			database.run((db) =>
				db
					.collection<StoredServerHeartbeat>("renown_server_heartbeats")
					.find({ syncedAt: { $gte: cutoff } })
					.limit(100)
					.toArray()
			),
			database.run((db) =>
				db
					.collection<StoredServerProgress>("renown_server_progress")
					.find({ syncedAt: { $gte: cutoff } })
					.limit(500)
					.toArray()
			),
		],
		{ concurrency: "unbounded" }
	);
	return groupActivity(heartbeats, rows);
}).pipe(orDefault((): PublicActivityServer[] => []));

/**
 * The public portal payload: rotation, live servers, leaderboards and recent
 * matches. It reads no session, so one copy serves every visitor.
 */
export const buildPortalBootstrap = Effect.gen(function* () {
	const { activity, career, config, mission, recentRuns, season, wave } =
		yield* Effect.all(
			{
				activity: readActivityServers,
				career: readLeaderboardEntries("career"),
				config: readRenownConfig,
				mission: readLeaderboardEntries("mission"),
				recentRuns: readRecentRuns(12),
				season: readLeaderboardEntries("season"),
				wave: readLeaderboardEntries("wave"),
			},
			{ concurrency: "unbounded" }
		);
	const now = new Date(yield* Clock.currentTimeMillis);
	const base = {
		...getPortalSnapshot(now, config),
		webSpellPurchases: env.RENOWN_WEB_SPELL_PURCHASES === "on",
	};
	const bootstrap: PortalBootstrap = {
		generatedAt: now.toISOString(),
		snapshot: {
			...base,
			// One copy serves every visitor, so before the servers open it
			// carries no address to join by.
			activity: playIsOpen() ? activity : withoutConnectAddress(activity),
			leaderboards: { career, mission, season, wave },
			recentRuns: recentRuns.length > 0 ? recentRuns : base.recentRuns,
		},
	};
	return bootstrap;
});

/** The signed-in player's own profile, stats and progression. */
export const readPortalPersonal = Effect.fn("readPortalPersonal")(function* (
	userId: string,
	userName: string
) {
	const database = yield* Database;
	const steamId = yield* findSteamIdForUser(userId);
	const [latest, stored, loadout] = yield* Effect.all(
		[
			steamId
				? findLatestServerProgress(steamId).pipe(
						Effect.orElseSucceed(() => undefined)
					)
				: Effect.succeed(undefined),
			database
				.run((db) =>
					db
						.collection<StoredProfile>("renown_profiles")
						.findOne({ _id: userId })
				)
				.pipe(Effect.orElseSucceed(() => null)),
			steamId
				? database
						.run((db) =>
							db
								.collection<StoredSpellLoadout>("renown_spell_loadouts")
								.findOne({ _id: steamId })
						)
						.pipe(Effect.orElseSucceed(() => null))
				: Effect.succeed(null),
		],
		{ concurrency: "unbounded" }
	);
	const profile = profileFromProgress(
		latest,
		userName,
		DEFAULT_PROFILE,
		yield* Clock.currentTimeMillis
	);
	const personal: PortalPersonal = {
		defaultStats: latest ? playerStatsFromProgress(latest) : DEFAULT_STATS,
		profile: {
			...profile,
			badges: stored?.badges ?? profile.badges,
			ownedSpellItems:
				loadout?.ownedSpellItems ??
				stored?.ownedSpellItems ??
				profile.ownedSpellItems,
			spellShards:
				loadout?.spellShards ??
				stored?.spellShards ??
				(typeof latest?.xp?.spellShards === "number"
					? Math.trunc(nonNegativeNumber(latest.xp.spellShards))
					: profile.spellShards),
			statDisplays: stored?.statDisplays ?? profile.statDisplays,
		},
		progression: latest
			? playerProgressionFromProgress(latest, DEFAULT_SEASON.passLevels)
			: DEFAULT_PROGRESSION,
	};
	return personal;
});

/**
 * Indexes for the public read paths (recent matches, live servers, ranked
 * leaderboards, a player's latest progress, a merc's stored loadout, one
 * document per SteamID64). The server creates them in the
 * background at start, so a slow database never delays the first answer.
 */
export const ensureReadIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection("renown_run_sessions").createIndex({ syncedAt: -1 })
			),
			database.run((db) =>
				db.collection("renown_server_heartbeats").createIndex({ syncedAt: -1 })
			),
			database.run((db) =>
				db.collection("renown_server_progress").createIndex({ syncedAt: -1 })
			),
			database.run((db) =>
				db
					.collection("renown_server_progress")
					.createIndex({ steamId: 1, syncedAt: -1 })
			),
			database.run((db) =>
				db
					.collection("renown_leaderboard_entries")
					.createIndex({ scope: 1, value: -1, updatedAt: 1 })
			),
			database.run((db) =>
				db
					.collection(LOADOUT_COLLECTION)
					.createIndex({ steamId: 1 }, { unique: true })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} read indexes`
		);
	}
});
