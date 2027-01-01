import type {
	ActivityServer,
	AotSide,
	LeaderboardEntry,
	PlayerStats,
	PlaylistId,
	PortalSnapshot,
	ProgressionSnapshot,
	RenownAdminConfig,
	StatKey,
} from "@renown/game-data";
import {
	currentServerId,
	type DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	getCasualProgression,
	isAotSide,
	isCurrentSeasonProgress,
	normalizeAdminContract,
	parseRunScoreboard,
	SPELLS,
} from "@renown/game-data";

// Stored document shapes and the pure functions that turn them into the
// public API shapes. Nothing here reads the database or the clock service.

export type StoredLeaderboardEntry = {
	displayName?: unknown;
	mapId?: unknown;
	mode?: unknown;
	steamId?: unknown;
	unit?: unknown;
	value?: unknown;
};

const STEAM_ID_64 = /^[0-9]{17}$/;

export function isLeaderboardMode(
	value: unknown
): value is NonNullable<LeaderboardEntry["mode"]> {
	return value === "rift" || value === "expedition" || value === "aot";
}

export function publicLeaderboardEntry(
	row: StoredLeaderboardEntry,
	rank: number
): LeaderboardEntry | undefined {
	if (
		typeof row.displayName !== "string" ||
		!row.displayName.trim() ||
		typeof row.unit !== "string" ||
		!row.unit.trim() ||
		typeof row.value !== "number" ||
		!Number.isFinite(row.value)
	) {
		return;
	}
	const entry: LeaderboardEntry = {
		displayName: row.displayName,
		rank,
		unit: row.unit,
		value: Math.max(0, row.value),
	};
	if (typeof row.mapId === "string") {
		entry.mapId = row.mapId;
	}
	if (isLeaderboardMode(row.mode)) {
		entry.mode = row.mode;
	}
	// Public already: a merc's records page is at their Steam ID. The site
	// uses it to find their look for the podium.
	if (typeof row.steamId === "string" && STEAM_ID_64.test(row.steamId)) {
		entry.steamId = row.steamId;
	}
	return entry;
}

export type StoredRenownConfig = RenownAdminConfig & {
	_id: string;
	seedVersion?: number;
	/** Who changed which tunable or boss, newest last (tunables-store.ts). */
	tunablesHistory?: unknown[];
	updatedAt?: Date;
};

export type StoredServerProgress = {
	/** Contract progress as the game server last reported it. Read loosely:
	 * rows from older syncs may hold anything here. */
	contracts?: unknown;
	/** What the player owns, as the game server last reported it. */
	inventory?: {
		equippedSpell?: unknown;
		spellTokens?: Record<string, unknown>;
		tokens?: Record<string, unknown>;
	};
	map?: string;
	missionId?: string;
	mode?: "rift" | "expedition" | "aot";
	/** The season the season XP in `xp` was earned in; missing means Season 0. */
	seasonNumber?: number;
	/** Of a merc's rows added up (progress-reads.ts): the season XP past level
	 * 100 that no server counted as overtime. Never stored. */
	seasonOverXp?: number;
	/** When the API took the report; `syncedAt` is the game server's clock. */
	receivedAt?: Date;
	serverId?: string;
	stats?: Record<string, unknown>;
	steamId: string;
	syncedAt?: Date;
	xp?: Record<string, unknown>;
};

export type StoredServerHeartbeat = {
	/** The builds it reported (server-builds.ts). Missing before: none. */
	aotCommit?: string | null;
	/** The side of its AOT mission (#177); missing on MvM or before. */
	aotSide?: AotSide | null;
	aotVersion?: string | null;
	/**
	 * When Renown put it to sleep after this report (server-sleep.ts). Its next
	 * real report ends it. Missing or null: it is awake.
	 */
	asleepAt?: Date | null;
	buildCommit?: string | null;
	/** Since when it sends no build; null while it does. */
	buildMissingSince?: Date | null;
	buildVersion?: string | null;
	connectAddress: string | null;
	/**
	 * Steam IDs of the mercs of the last run whose slots the server holds:
	 * gone, or still loading in. They are not in `players`.
	 */
	crewHeld?: readonly string[] | null;
	/** When the server lets go of `crewHeld`. */
	crewHeldUntil?: Date | null;
	/** The region its runs count for with the Warlords, without a location. */
	honorRegion?: string | null;
	label: string;
	/** The Alchemy location id the server runs in, when it says. */
	location?: string | null;
	map: string;
	maxPlayers: number;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	/** An HTTPS URL on the game host that answers 204, for an exact ping. */
	pingUrl?: string | null;
	/**
	 * RED seats mercs left mid-run that nobody filled yet (short-handed.ts).
	 * Missing from an older plugin: none.
	 */
	openRedSlots?: number | null;
	players: number;
	playlistId?: PlaylistId | null;
	/** True while a run is under way. Missing from an older plugin: false. */
	runInProgress?: boolean | null;
	sequence: number;
	serverId: string;
	/**
	 * "aot" for a server on Attack on Teufort that takes queue orders
	 * (game-data server-types.ts). Missing: its playlist says.
	 */
	serverType?: "aot" | null;
	/** The player slots it launched with. Missing from an older plugin. */
	slots?: number | null;
	/**
	 * It has the AOT build and an AOT map installed, so the pool may move it
	 * to AOT (server-pool.ts). Missing from an older plugin: it may not.
	 */
	aotReady?: boolean | null;
	/**
	 * The playlists its plugin build runs, with commas between, so the pool
	 * never sends it to a newer one (game-data playlist-support.ts). Missing
	 * from an older plugin: every playlist that came before the list.
	 */
	playlists?: string | null;
	/** Its plugin plays Mission workshop missions (#360). Missing: it does
	 * not. */
	playsWorkshop?: boolean | null;
	/** Taken for a private game (server-access-store.ts): the queue seats
	 * nobody on it. Missing: public. */
	private?: boolean;
	/**
	 * An admin's sm_renown_mode holds its mode (#151), so the walk-in rule
	 * never moves it; a queue order still does. Missing: not held.
	 */
	adminHeld?: boolean | null;
	status: "live" | "starting" | "quiet";
	syncedAt: Date;
	/** The wave in play or next, and the run's waves (0 when endless). */
	wave?: number | null;
	waves?: number | null;
};

/**
 * A merc's imprints as the site saved them before Australium bars paid for
 * them (#178). `spellShards` is the old balance an older plugin still reads
 * from GET /api/renown/player-config; nothing writes it any more.
 */
export type StoredSpellLoadout = {
	_id: string;
	ownedSpellItems?: string[];
	spellShards?: number;
	updatedAt?: Date;
	weaponSpells?: {
		melee?: string | null;
		primary?: string | null;
		secondary?: string | null;
	};
};

export function serverContractDefinition(
	entry: RenownAdminConfig["contracts"][number]
) {
	const normalized = normalizeAdminContract(entry);
	return {
		actorField: entry.actorField ?? normalized.actorField ?? "player",
		actorType: entry.actorType ?? normalized.actorType ?? "index",
		amountField:
			entry.amountField ?? normalized.amountField ?? normalized.statKey,
		cadence: normalized.cadence,
		displayName: entry.displayName ?? normalized.title,
		event: entry.event ?? normalized.event ?? "player_hurt",
		filters: normalized.filters ?? {},
		id: normalized.id,
		map: entry.map ?? normalized.mapId,
		mission: entry.mission ?? normalized.mission ?? "",
		mode: entry.mode ?? normalized.mode,
		parent: normalized.parent ?? "",
		points: normalized.points ?? 1,
		rewards: entry.rewards ?? normalized.reward,
		target: entry.target ?? normalized.goal,
	};
}

export const SERVER_STAT_KEYS: readonly StatKey[] = [
	"kills",
	"deaths",
	"assists",
	"damage",
	"healing",
	"buildingsBuilt",
	"buildingsDestroyed",
	"robotsKilled",
	"giantsKilled",
	"tanksDestroyed",
	"sentryBustersDestroyed",
	"creditsCollected",
	"wavesCleared",
	"revives",
	"bossDamage",
	"bombResets",
	"headshots",
	"backstabs",
	"captures",
	"damageTaken",
	"timePlayedSeconds",
	"bestWave",
	"missionsCompleted",
	"ducksEarned",
	"extractions",
	"haulBanked",
	"bestHaul",
	"halloweenBosses",
	"bombsDeployed",
	"defendersDestroyed",
	"gauntletRuns",
	"gauntletBestDepth",
	"perksPicked",
];

export function nonNegativeNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, value)
		: 0;
}

export function playerStatsFromProgress(
	progress: StoredServerProgress
): PlayerStats {
	return Object.fromEntries(
		SERVER_STAT_KEYS.map((key) => [
			key,
			nonNegativeNumber(progress.stats?.[key]),
		])
	) as PlayerStats;
}

export function storedRunStats(value: unknown): PlayerStats | undefined {
	if (!(typeof value === "object" && value !== null)) {
		return;
	}
	return playerStatsFromProgress({
		stats: value as Record<string, unknown>,
		steamId: "run",
	});
}

/**
 * A merc's progression from their latest progress row. Season XP and the
 * season pass level count only in the season they were earned in: once the
 * season moves on, the merc starts the new one at level 1 until a game server
 * reports otherwise.
 */
export function playerProgressionFromProgress(
	progress: StoredServerProgress,
	seasonPassMaxLevel: number,
	currentSeasonNumber = 0
): ProgressionSnapshot {
	const thisSeason = isCurrentSeasonProgress(
		progress.seasonNumber,
		currentSeasonNumber
	);
	const careerXp = nonNegativeNumber(progress.xp?.career);
	const seasonXp = thisSeason ? nonNegativeNumber(progress.xp?.season) : 0;
	const career = getCasualProgression(careerXp);
	const season = getCasualProgression(seasonXp);
	const stats = playerStatsFromProgress(progress);
	const seasonPassLevel = Math.min(
		seasonPassMaxLevel,
		Math.max(
			1,
			Math.trunc(
				(thisSeason ? nonNegativeNumber(progress.xp?.seasonPassLevel) : 0) ||
					season.level
			)
		)
	);
	return {
		...DEFAULT_PROGRESSION,
		bestWave: stats.bestWave,
		careerGrade: career.grade,
		careerLevel: career.level,
		careerRank: career.rank,
		careerTier: career.tier,
		careerXp,
		careerXpForLevel: career.xpForLevel,
		careerXpToNext: career.xpToNext,
		missionsCompleted: stats.missionsCompleted,
		seasonGrade: season.grade,
		seasonLevel: season.level,
		seasonPassLevel,
		seasonPassLevelCount: seasonPassMaxLevel,
		seasonPassMaxLevel,
		seasonTier: season.tier,
		seasonXp,
		seasonXpForLevel: season.xpForLevel,
		seasonXpToNext: season.xpToNext,
		teamSupportXp: Math.trunc(nonNegativeNumber(progress.xp?.teamSupport)),
		timePlayedSeconds: stats.timePlayedSeconds,
		weeklyBoostMultiplier: Math.max(
			1,
			Math.trunc(nonNegativeNumber(progress.xp?.weeklyBoostMultiplier)) || 2
		),
		weeklyBoostUnlocked: progress.xp?.weeklyBoostUnlocked === true,
		weeklyBoostXpBank: Math.trunc(
			nonNegativeNumber(progress.xp?.weeklyBoostBank)
		),
		weeklyBoostXpUsed: Math.trunc(
			nonNegativeNumber(progress.xp?.weeklyBoostConsumed)
		),
		weeklyDailyStreak: Math.trunc(
			nonNegativeNumber(progress.xp?.weeklyDailyStreak)
		),
		weeklyDailyStreakGoal: Math.max(
			1,
			Math.trunc(nonNegativeNumber(progress.xp?.weeklyDailyStreakGoal)) || 3
		),
	};
}

/**
 * The tokens and spells of a player, from the last report of a game server.
 * A player no server reported on yet owns nothing the portal can show.
 */
export function inventoryFromProgress(
	progress: StoredServerProgress | undefined
): Pick<typeof DEFAULT_PROFILE, "equippedSpell" | "spellTokens" | "tokens"> {
	const inventory = progress?.inventory;
	const held = (counts: Record<string, unknown> | undefined) =>
		Object.entries(counts ?? {}).flatMap(([key, count]) => {
			const value = Math.trunc(nonNegativeNumber(count));
			return value > 0 ? [[key, value] as const] : [];
		});
	const spellCounts = new Map(held(inventory?.spellTokens));
	const spellTokens = SPELLS.map((spell) => spell.id).filter((id) =>
		spellCounts.has(id)
	);
	return {
		// A spell is equipped only while the player still holds its token.
		equippedSpell:
			spellTokens.find((id) => id === inventory?.equippedSpell) ?? null,
		spellTokens,
		tokens: Object.fromEntries(held(inventory?.tokens)),
	};
}

export function profileFromProgress(
	progress: StoredServerProgress | undefined,
	name: string,
	baseProfile: typeof DEFAULT_PROFILE,
	now: number
): typeof DEFAULT_PROFILE {
	const syncedAt = progress?.syncedAt?.getTime() ?? 0;
	const online = syncedAt > now - 180_000;
	return {
		...baseProfile,
		...inventoryFromProgress(progress),
		currentActivity:
			progress && progress.map && progress.mode
				? {
						mapId: progress.map,
						mission: progress.missionId ?? "Operation in progress",
						mode: progress.mode,
						serverId: progress.serverId
							? currentServerId(progress.serverId)
							: "renown",
						serverLabel: progress.serverId
							? currentServerId(progress.serverId)
							: "Renown server",
						status: online ? "Deployed" : "Offline",
					}
				: null,
		displayName: name || baseProfile.displayName,
		online,
	};
}

export type PublicRunSession = PortalSnapshot["recentRuns"][number];

export function publicRunSession(
	row: Record<string, unknown>
): PublicRunSession {
	return {
		// A won Raid or Escort is a win of the merc too, though it cleared no
		// mission (#948).
		completed: row.completed === true || Boolean(row.objectiveWin),
		displayName:
			typeof row.displayName === "string"
				? row.displayName
				: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
		ducksEarned: typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
		durationSeconds:
			typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
		id: `${String(row.runId ?? row._id)}-${String(row.steamId ?? "player")}`,
		...(isAotSide(row.aotSide) ? { aotSide: row.aotSide } : {}),
		mapId: typeof row.map === "string" ? row.map : "unknown",
		mission: typeof row.missionId === "string" ? row.missionId : "run",
		mode: isLeaderboardMode(row.mode) ? row.mode : "rift",
		scoreboard: parseRunScoreboard(row.scoreboard),
		serverLabel:
			typeof row.serverId === "string"
				? currentServerId(row.serverId)
				: "Renown server",
		stars: typeof row.stars === "number" ? row.stars : 0,
		stats: storedRunStats(row.stats),
		wave: typeof row.wave === "number" ? row.wave : 0,
		waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
	};
}

/** A live server as the portal lists it (game-data's ActivityServer), with
 * members to fill in. */
export type PublicActivityServer = Omit<ActivityServer, "members"> & {
	members: Array<{ displayName: string; status: string }>;
};
