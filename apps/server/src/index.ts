import { fileURLToPath } from "node:url";
import { devToolsMiddleware } from "@ai-sdk/devtools";
import { google } from "@ai-sdk/google";
import { serve } from "@hono/node-server";
import { auth } from "@renown/auth";
import { client } from "@renown/db";
import { env } from "@renown/env/server";
import type {
	LeaderboardEntry,
	PlayerStats,
	PortalBootstrap,
	PortalPersonal,
	PlaylistId,
	PortalSnapshot,
	ProfileSnapshot,
	ProgressionSnapshot,
	RenownAdminConfig,
	StatKey,
} from "@renown/game-data";
import {
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_LEADERBOARDS,
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_RUNS,
	DEFAULT_SEASON,
	DEFAULT_STATS,
	getCasualProgression,
	getPlaylistNextMap,
	getPlaylistStates,
	getPortalSnapshot,
	isPlaylistId,
	MODIFIERS,
	normalizeAdminContract,
	PLAYLIST_IDS,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import {
	convertToModelMessages,
	createUIMessageStreamResponse,
	streamText,
	toUIMessageStream,
	wrapLanguageModel,
} from "ai";
import { initLogger } from "evlog";
import { createAILogger, createEvlogIntegration } from "evlog/ai";
import {
	type BetterAuthInstance,
	createAuthMiddleware,
} from "evlog/better-auth";
import { createFsDrain } from "evlog/fs";
import { type EvlogVariables, evlog } from "evlog/hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { z } from "zod";

import {
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "./renown-sync-schema";

initLogger({
	env: { service: "renown-server" },
});

const identifyUser = createAuthMiddleware(auth as BetterAuthInstance, {
	exclude: ["/api/auth/**"],
	maskEmail: true,
});

const app = new Hono<EvlogVariables>();
const aiTextPartSchema = z
	.object({
		text: z.string().max(20_000),
		type: z.literal("text"),
	})
	.strict();
const aiMessageSchema = z
	.object({
		id: z.string().max(128).optional(),
		parts: z.array(aiTextPartSchema).max(64),
		role: z.enum(["user", "assistant"]),
	})
	.passthrough();
const aiRequestSchema = z
	.object({
		messages: z.array(aiMessageSchema).min(1).max(64),
	})
	.strict();
const motdTicketRequestSchema = z
	.object({
		purpose: z.enum(["match", "portal"]).default("portal"),
		runId: z
			.string()
			.regex(/^[a-z0-9_-]{1,64}$/)
			.optional(),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.purpose === "match" && !value.runId) {
			context.addIssue({
				code: "custom",
				message: "A match ticket requires a run ID",
				path: ["runId"],
			});
		}
		if (value.purpose === "portal" && value.runId) {
			context.addIssue({
				code: "custom",
				message: "A portal ticket cannot include a run ID",
				path: ["runId"],
			});
		}
	});
const matchQuerySchema = z
	.object({
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
	})
	.strict();
const playlistIdSchema = z.enum(
	PLAYLIST_IDS as unknown as [PlaylistId, ...PlaylistId[]]
);
const playlistServerQuerySchema = z
	.object({
		map: z
			.string()
			.regex(/^[a-z0-9_]{0,64}$/)
			.optional(),
		popfile: z
			.string()
			.regex(/^[a-z0-9_+.-]{0,96}$/)
			.optional(),
	})
	.strict();
const serverHeartbeatSchema = z
	.object({
		connectAddress: z
			.string()
			.regex(/^[A-Za-z0-9._:-]{0,128}$/)
			.nullable(),
		label: z.string().min(1).max(96),
		map: z.string().regex(/^[a-z0-9_]{1,64}$/),
		maxPlayers: z.number().int().min(1).max(10),
		missionId: z.string().max(96),
		mode: z.enum(["rift", "expedition", "aot"]),
		players: z.number().int().min(0).max(10),
		playlistId: playlistIdSchema.optional(),
		sequence: z.number().int().nonnegative(),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		status: z.enum(["live", "starting", "quiet"]),
		syncedAt: z.iso.datetime(),
	})
	.strict()
	.refine((value) => value.players <= value.maxPlayers, {
		message: "players cannot exceed maxPlayers",
		path: ["players"],
	});
const playerConfigQuerySchema = z
	.object({
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
	})
	.strict();
const seasonConfigSchema = z
	.object({
		endDate: z.iso.date().nullable(),
		id: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		label: z.string().min(1).max(96),
		number: z.number().int().nonnegative().max(999),
		passLevels: z.number().int().min(1).max(100),
		startDate: z.iso.date(),
	})
	.strict();
const contractDefinitionSchema = z
	.object({
		actorField: z
			.string()
			.regex(/^[a-z0-9_]{1,32}$/)
			.optional(),
		actorType: z.enum(["auto", "index", "userid", "team"]).optional(),
		amountField: z
			.string()
			.regex(/^[a-z0-9_]{0,32}$/)
			.optional(),
		badge: z.string().max(96).optional(),
		cadence: z.enum(["daily", "weekly", "season", "loop"]),
		description: z.string().min(1).max(256).optional(),
		displayName: z.string().min(1).max(96).optional(),
		event: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		filters: z
			.record(z.string().regex(/^[a-z0-9_]{1,32}$/), z.string().max(64))
			.default({}),
		goal: z.number().int().positive().max(1_000_000_000).optional(),
		id: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		map: z
			.string()
			.regex(/^[a-z0-9_*]{1,64}$/)
			.optional(),
		mapId: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		mission: z.string().max(96).optional(),
		mode: z.enum(["any", "rift", "expedition", "aot"]).default("rift"),
		progress: z.number().int().nonnegative().max(1_000_000_000).default(0),
		reward: z
			.object({
				badge: z.string().max(96),
				bonusXp: z.number().int().nonnegative().max(1_000_000),
				cosmetic: z.string().max(96),
				title: z.string().max(96),
			})
			.strict()
			.optional(),
		rewards: z
			.object({
				badge: z.string().max(96),
				bonusXp: z.number().int().nonnegative().max(1_000_000),
				cosmetic: z.string().max(96),
				title: z.string().max(96),
			})
			.strict()
			.optional(),
		statKey: z
			.enum([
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
			])
			.optional(),
		target: z.number().int().positive().max(1_000_000_000).optional(),
		title: z.string().min(1).max(96).optional(),
	})
	.strict();
const seasonContractDefinitionSchema = contractDefinitionSchema
	.extend({ season: z.string().regex(/^[a-z0-9_-]{1,32}$/) })
	.strict();
const masteryContractDefinitionSchema = contractDefinitionSchema
	.extend({
		bonusXp: z.number().int().nonnegative().max(1_000_000),
		className: z.string().min(1).max(32),
		masteryLevel: z.number().int().min(1).max(4),
		season: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		weaponName: z.string().min(1).max(64),
	})
	.strict();
const passRewardItemSchema = z
	.object({
		id: z.string().regex(/^[a-z0-9_-]{1,96}$/),
		kind: z.enum([
			"aura",
			"badge",
			"banner",
			"emote",
			"sheen",
			"title",
			"trail",
		]),
		label: z.string().min(1).max(96),
	})
	.strict();
const seasonPassRewardSchema = z
	.object({
		free: passRewardItemSchema,
		level: z.number().int().min(1).max(100),
		premium: passRewardItemSchema,
	})
	.strict();
const duckPassRewardSchema = z
	.object({
		ducksRequired: z.number().int().positive().max(1_000_000),
		elite: z.boolean(),
		level: z.number().int().min(1).max(100),
		reward: z.string().min(1).max(96),
	})
	.strict();
const operationConfigSchema = z
	.object({
		dailyExpeditionCount: z.number().int().min(1).max(2),
		dailyResetHourUtc: z.number().int().min(0).max(23),
		maxPlayers: z.number().int().min(1).max(10),
		minPlayers: z.number().int().min(1).max(10),
		rotationPool: z.enum(["aot", "mixed", "stock"]),
		weeklyMissionCount: z.number().int().min(1).max(5),
		weeklyResetDayUtc: z.number().int().min(0).max(6),
	})
	.strict();
const featuredEventSchema = z
	.object({
		description: z.string().min(1).max(256),
		endsAt: z.iso.datetime(),
		id: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		label: z.string().min(1).max(96),
		mapId: z.string().regex(/^[a-z0-9_]{1,64}$/),
		mode: z.enum(["rift", "expedition", "aot"]),
		multiplier: z.number().int().min(1).max(4),
	})
	.strict();
const adminConfigSchema = z
	.object({
		contracts: z.array(contractDefinitionSchema).max(512).default([]),
		duckPassRewards: z.array(duckPassRewardSchema).max(100).default([]),
		enabledAotRouteIds: z
			.array(z.string().regex(/^[a-z0-9_-]{1,96}$/))
			.max(128)
			.default([]),
		enabledMapIds: z
			.array(z.string().regex(/^[a-z0-9_]{1,64}$/))
			.max(512)
			.default([]),
		enabledMissionIds: z
			.array(z.string().regex(/^[a-z0-9_+.-]{1,96}$/))
			.max(1024)
			.default([]),
		enabledPlaylistIds: z.array(playlistIdSchema).max(16).default([]),
		featuredEvent: featuredEventSchema.nullable().default(null),
		mapContracts: z
			.record(
				z.string().regex(/^[a-z0-9_]{1,64}$/),
				z.array(z.string().regex(/^[a-z0-9_-]{1,64}$/)).max(128)
			)
			.default({}),
		masteryContracts: z
			.array(masteryContractDefinitionSchema)
			.max(128)
			.default([]),
		operation: operationConfigSchema.default({
			dailyExpeditionCount: 2,
			dailyResetHourUtc: 0,
			maxPlayers: 10,
			minPlayers: 1,
			rotationPool: "mixed",
			weeklyMissionCount: 5,
			weeklyResetDayUtc: 2,
		}),
		season: seasonConfigSchema.default({
			endDate: null,
			id: "season-0",
			label: "Season 0",
			number: 0,
			passLevels: 100,
			startDate: "2026-08-01",
		}),
		seasonContracts: z
			.array(seasonContractDefinitionSchema)
			.max(512)
			.default([]),
		seasonPassRewards: z.array(seasonPassRewardSchema).max(100).default([]),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.operation.minPlayers > value.operation.maxPlayers) {
			context.addIssue({
				code: "custom",
				message: "minPlayers cannot exceed maxPlayers",
				path: ["operation", "minPlayers"],
			});
		}
		if (
			value.enabledAotRouteIds.length > 0 &&
			new Set(value.enabledAotRouteIds).size <
				value.operation.weeklyMissionCount
		) {
			context.addIssue({
				code: "custom",
				message:
					"The enabled AOT route pool must cover the weekly Mission count",
				path: ["enabledAotRouteIds"],
			});
		}
		if (
			new Set(value.seasonPassRewards.map((reward) => reward.level)).size !==
			value.seasonPassRewards.length
		) {
			context.addIssue({
				code: "custom",
				message: "Season pass levels must be unique",
				path: ["seasonPassRewards"],
			});
		}
	});
const leaderboardQuerySchema = z
	.object({
		map: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		mode: z.enum(["rift", "expedition", "aot"]).optional(),
		scope: z.enum(["wave", "mission", "season", "career"]).default("season"),
	})
	.strict();

type StoredLeaderboardEntry = {
	displayName?: unknown;
	mapId?: unknown;
	mode?: unknown;
	unit?: unknown;
	value?: unknown;
};

function isLeaderboardMode(
	value: unknown
): value is NonNullable<LeaderboardEntry["mode"]> {
	return value === "rift" || value === "expedition" || value === "aot";
}

function publicLeaderboardEntry(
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
	return entry;
}

const profileUpdateSchema = z
	.object({
		badges: z.array(z.string().max(64)).max(5),
		statDisplays: z
			.array(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/))
			.max(9),
	})
	.strict();
const spellPurchaseSchema = z
	.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
		slot: z.enum(["primary", "secondary", "melee"]),
	})
	.strict();

type StoredRenownConfig = RenownAdminConfig & {
	_id: string;
	seedVersion?: number;
	updatedAt?: Date;
};

type StoredServerProgress = {
	map?: string;
	missionId?: string;
	mode?: "rift" | "expedition" | "aot";
	serverId?: string;
	stats?: Record<string, unknown>;
	steamId: string;
	syncedAt?: Date;
	xp?: Record<string, unknown>;
};

type StoredServerHeartbeat = {
	connectAddress: string | null;
	label: string;
	map: string;
	maxPlayers: number;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	players: number;
	playlistId?: PlaylistId | null;
	sequence: number;
	serverId: string;
	status: "live" | "starting" | "quiet";
	syncedAt: Date;
};

type StoredSpellLoadout = {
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

async function readRenownConfig(): Promise<RenownAdminConfig> {
	try {
		const stored = await client
			.collection<StoredRenownConfig>("renown_game_config")
			.findOne({ _id: "current" });
		if (!stored) {
			return DEFAULT_ADMIN_CONFIG;
		}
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
		return {
			...DEFAULT_ADMIN_CONFIG,
			...parsed.data,
			contracts:
				parsed.data.contracts.length > 0
					? parsed.data.contracts
					: DEFAULT_ADMIN_CONFIG.contracts,
			duckPassRewards:
				parsed.data.duckPassRewards.length > 0
					? parsed.data.duckPassRewards
					: DEFAULT_ADMIN_CONFIG.duckPassRewards,
			enabledAotRouteIds:
				parsed.data.enabledAotRouteIds.length > 0
					? parsed.data.enabledAotRouteIds
					: DEFAULT_ADMIN_CONFIG.enabledAotRouteIds,
			enabledMapIds:
				parsed.data.enabledMapIds.length > 0
					? parsed.data.enabledMapIds
					: DEFAULT_ADMIN_CONFIG.enabledMapIds,
			enabledMissionIds:
				parsed.data.enabledMissionIds.length > 0
					? parsed.data.enabledMissionIds
					: DEFAULT_ADMIN_CONFIG.enabledMissionIds,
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
	} catch {
		return DEFAULT_ADMIN_CONFIG;
	}
}

async function isRenownAdmin(c: { req: { raw: Request } }): Promise<boolean> {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	return (session?.user as { role?: unknown } | undefined)?.role === "admin";
}

function hasRenownSyncConfig(): boolean {
	return Boolean(
		env.RENOWN_SYNC_TOKEN &&
			(env.RENOWN_SYNC_SERVER_ID || env.RENOWN_SYNC_SERVER_IDS)
	);
}

function isConfiguredServerId(serverId: string): boolean {
	const configuredIds = [
		env.RENOWN_SYNC_SERVER_ID,
		...(env.RENOWN_SYNC_SERVER_IDS?.split(",") ?? []),
	];
	return configuredIds.some((entry) => entry?.trim() === serverId);
}

function serverContractDefinition(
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
		rewards: entry.rewards ?? normalized.reward,
		target: entry.target ?? normalized.goal,
	};
}

async function findSteamIdForUser(userId: string): Promise<string | undefined> {
	try {
		const account = await client
			.collection<{ accountId?: string; providerId?: string; userId?: string }>(
				"account"
			)
			.findOne({ providerId: "steam", userId });
		if (
			account?.providerId === "steam" &&
			typeof account.accountId === "string" &&
			/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/.test(account.accountId)
		) {
			return account.accountId;
		}
	} catch {
		// Steam account lookup is optional for email-only Better Auth accounts.
	}
}

async function findLatestServerProgress(
	steamId: string
): Promise<StoredServerProgress | undefined> {
	const rows = await client
		.collection<StoredServerProgress>("renown_server_progress")
		.find({ steamId })
		.sort({ syncedAt: -1 })
		.limit(1)
		.toArray();
	return rows[0];
}

const SERVER_STAT_KEYS: readonly StatKey[] = [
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
];

function nonNegativeNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, value)
		: 0;
}

function playerStatsFromProgress(progress: StoredServerProgress): PlayerStats {
	return Object.fromEntries(
		SERVER_STAT_KEYS.map((key) => [
			key,
			nonNegativeNumber(progress.stats?.[key]),
		])
	) as PlayerStats;
}

function storedRunStats(value: unknown): PlayerStats | undefined {
	if (!(typeof value === "object" && value !== null)) {
		return;
	}
	return playerStatsFromProgress({
		stats: value as Record<string, unknown>,
		steamId: "run",
	});
}

function playerProgressionFromProgress(
	progress: StoredServerProgress,
	seasonPassMaxLevel: number
): ProgressionSnapshot {
	const careerXp = nonNegativeNumber(progress.xp?.career);
	const seasonXp = nonNegativeNumber(progress.xp?.season);
	const career = getCasualProgression(careerXp);
	const season = getCasualProgression(seasonXp);
	const stats = playerStatsFromProgress(progress);
	const seasonPassLevel = Math.min(
		seasonPassMaxLevel,
		Math.max(
			1,
			Math.trunc(
				nonNegativeNumber(progress.xp?.seasonPassLevel) || season.level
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
		duckPassLevel: Math.min(
			DEFAULT_PROGRESSION.duckPassMaxLevel,
			Math.max(0, Math.trunc(nonNegativeNumber(progress.xp?.duckPassLevel)))
		),
		ducks: stats.ducksEarned,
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
		spellShards: Math.trunc(nonNegativeNumber(progress.xp?.spellShards)),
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

function profileFromProgress(
	progress: StoredServerProgress | undefined,
	name: string,
	baseProfile: typeof DEFAULT_PROFILE
): typeof DEFAULT_PROFILE {
	const syncedAt = progress?.syncedAt?.getTime() ?? 0;
	const online = syncedAt > Date.now() - 180_000;
	return {
		...baseProfile,
		currentActivity:
			progress && progress.map && progress.mode
				? {
						mapId: progress.map,
						mission: progress.missionId ?? "Operation in progress",
						mode: progress.mode,
						serverId: progress.serverId ?? "renown",
						serverLabel: progress.serverId ?? "Renown server",
						status: online ? "Deployed" : "Offline",
					}
				: null,
		displayName: name || baseProfile.displayName,
		online,
	};
}

async function hashMotdTicket(ticket: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(ticket)
	);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0")
	).join("");
}

app.use(
	evlog({
		drain: process.env.NODE_ENV === "production" ? undefined : createFsDrain(),
	})
);
app.use("*", async (c, next) => {
	await identifyUser(c.get("log"), c.req.raw.headers, c.req.path);
	await next();
});

app.use(
	"/*",
	cors({
		allowHeaders: ["Content-Type", "Authorization"],
		allowMethods: ["GET", "POST", "OPTIONS"],
		credentials: true,
		origin: env.CORS_ORIGIN,
	})
);
app.use(
	"/api/renown/server-sync",
	bodyLimit({
		maxSize: 1_000_000,
		onError: (c) => c.json({ error: "Sync payload is too large" }, 413),
	})
);
app.use(
	"/api/renown/server-heartbeat",
	bodyLimit({
		maxSize: 16_384,
		onError: (c) => c.json({ error: "Heartbeat payload is too large" }, 413),
	})
);
app.use(
	"/api/renown/motd-ticket",
	bodyLimit({
		maxSize: 4096,
		onError: (c) => c.json({ error: "MOTD ticket request is too large" }, 413),
	})
);
app.use(
	"/api/renown/admin/config",
	bodyLimit({
		maxSize: 250_000,
		onError: (c) => c.json({ error: "Admin configuration is too large" }, 413),
	})
);
app.use(
	"/api/renown/profile",
	bodyLimit({
		maxSize: 16_384,
		onError: (c) => c.json({ error: "Profile payload is too large" }, 413),
	})
);
app.use(
	"/api/renown/spell-shop/purchase",
	bodyLimit({
		maxSize: 4096,
		onError: (c) =>
			c.json({ error: "Spell purchase payload is too large" }, 413),
	})
);
app.use(
	"/ai",
	bodyLimit({
		maxSize: 200_000,
		onError: (c) => c.json({ error: "AI request is too large" }, 413),
	})
);

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

type PublicRunSession = PortalSnapshot["recentRuns"][number];

function publicRunSession(row: Record<string, unknown>): PublicRunSession {
	return {
		completed: row.completed === true,
		displayName:
			typeof row.displayName === "string"
				? row.displayName
				: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
		ducksEarned: typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
		durationSeconds:
			typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
		id: `${String(row.runId ?? row._id)}-${String(row.steamId ?? "player")}`,
		mapId: typeof row.map === "string" ? row.map : "unknown",
		mission: typeof row.missionId === "string" ? row.missionId : "run",
		mode: isLeaderboardMode(row.mode) ? row.mode : "rift",
		serverLabel:
			typeof row.serverId === "string" ? row.serverId : "Renown server",
		stars: typeof row.stars === "number" ? row.stars : 0,
		stats: storedRunStats(row.stats),
		wave: typeof row.wave === "number" ? row.wave : 0,
		waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
	};
}

async function readRecentRuns(
	limit: number
): Promise<readonly PublicRunSession[]> {
	try {
		const rows = await client
			.collection("renown_run_sessions")
			.find({})
			.sort({ syncedAt: -1 })
			.limit(limit)
			.toArray();
		return rows.map((row) => publicRunSession(row));
	} catch {
		// An empty record set is truthful until a server reports a real match.
		return [];
	}
}

type LeaderboardScope = z.infer<typeof leaderboardQuerySchema>["scope"];

async function readLeaderboardEntries(
	scope: LeaderboardScope,
	filter: Readonly<Record<string, string>> = {}
): Promise<readonly LeaderboardEntry[]> {
	try {
		// A Mission record is a clear time, so the fastest one leads. Every
		// other scope ranks the highest value first. The older record wins a tie.
		const sortDirection = scope === "mission" ? 1 : -1;
		const rows = await client
			.collection<StoredLeaderboardEntry>("renown_leaderboard_entries")
			.find({ scope, ...filter })
			.sort({ value: sortDirection, updatedAt: 1 })
			.limit(50)
			.toArray();
		const entries = rows.reduce<LeaderboardEntry[]>((result, row) => {
			const entry = publicLeaderboardEntry(row, result.length + 1);
			if (entry) {
				result.push(entry);
			}
			return result;
		}, []);
		if (entries.length > 0) {
			return entries;
		}
	} catch {
		// Public portal data must still render while Mongo is unavailable.
	}
	return DEFAULT_LEADERBOARDS[scope];
}

type PublicActivityServer = {
	connectAddress: string | null;
	id: string;
	label: string;
	mapId: string;
	maxPlayers: number;
	members: Array<{ displayName: string; status: string }>;
	mission: string;
	mode: "rift" | "expedition" | "aot";
	playlistId?: PlaylistId;
	players: number;
	status: "live" | "starting" | "quiet";
};

async function readActivityServers(): Promise<PublicActivityServer[]> {
	try {
		const cutoff = new Date(Date.now() - 180_000);
		const [heartbeats, rows] = await Promise.all([
			client
				.collection<StoredServerHeartbeat>("renown_server_heartbeats")
				.find({ syncedAt: { $gte: cutoff } })
				.limit(100)
				.toArray(),
			client
				.collection<StoredServerProgress>("renown_server_progress")
				.find({ syncedAt: { $gte: cutoff } })
				.limit(500)
				.toArray(),
		]);
		const heartbeatByServer = new Map(
			heartbeats.map((heartbeat) => [heartbeat.serverId, heartbeat] as const)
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
				mission:
					typeof row.mode === "string" && row.mode === "rift"
						? "Mission in progress"
						: "Run in progress",
				mode: row.mode as "rift" | "expedition" | "aot",
				players: 0,
				status: "live",
			};
			if (!heartbeatByServer.has(row.serverId)) {
				current.players += 1;
			}
			if (
				typeof row.steamId === "string" &&
				!current.members.some(
					(member) => member.displayName === `Steam ${row.steamId?.slice(-6)}`
				)
			) {
				current.members.push({
					displayName: `Steam ${row.steamId.slice(-6)}`,
					status: "In game",
				});
			}
			grouped.set(row.serverId, current);
		}
		return [...grouped.values()];
	} catch {
		// A missing heartbeat means the server is not shown as online.
		return [];
	}
}

async function buildPortalBootstrap(): Promise<PortalBootstrap> {
	const [config, recentRuns, activity, career, mission, season, wave] =
		await Promise.all([
			readRenownConfig(),
			readRecentRuns(12),
			readActivityServers(),
			readLeaderboardEntries("career"),
			readLeaderboardEntries("mission"),
			readLeaderboardEntries("season"),
			readLeaderboardEntries("wave"),
		]);
	const base = getPortalSnapshot(new Date(), config);
	return {
		generatedAt: new Date().toISOString(),
		snapshot: {
			...base,
			activity,
			leaderboards: { career, mission, season, wave },
			recentRuns: recentRuns.length > 0 ? recentRuns : base.recentRuns,
		},
	};
}

// The bootstrap holds only public data, so one copy serves every visitor.
// A short lifetime keeps live server counts fresh, and one shared promise
// stops a burst of visitors from each running the same Mongo reads.
const BOOTSTRAP_TTL_MS = 10_000;
let bootstrapCache:
	| { expiresAt: number; value: Promise<PortalBootstrap> }
	| undefined;

function readPortalBootstrap(): Promise<PortalBootstrap> {
	const now = Date.now();
	if (bootstrapCache && bootstrapCache.expiresAt > now) {
		return bootstrapCache.value;
	}
	const value = buildPortalBootstrap();
	bootstrapCache = { expiresAt: now + BOOTSTRAP_TTL_MS, value };
	value.catch(() => {
		if (bootstrapCache?.value === value) {
			bootstrapCache = undefined;
		}
	});
	return value;
}

/** Drops the cached public payload after a write that changes it. */
function invalidatePortalBootstrap(): void {
	bootstrapCache = undefined;
}

async function readPortalPersonal(
	userId: string,
	userName: string
): Promise<PortalPersonal> {
	const steamId = await findSteamIdForUser(userId);
	const [latest, stored, loadout] = await Promise.all([
		steamId
			? findLatestServerProgress(steamId).catch(() => undefined)
			: undefined,
		client
			.collection<{
				_id: string;
				badges?: string[];
				ownedSpellItems?: string[];
				spellShards?: number;
				statDisplays?: ProfileSnapshot["statDisplays"];
			}>("renown_profiles")
			.findOne({ _id: userId })
			.catch(() => null),
		steamId
			? client
					.collection<StoredSpellLoadout>("renown_spell_loadouts")
					.findOne({ _id: steamId })
					.catch(() => null)
			: null,
	]);
	const profile = profileFromProgress(latest, userName, DEFAULT_PROFILE);
	return {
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
}

// Public portal data in one request: rotation, live servers, leaderboards and
// recent matches. It ignores the session on purpose, so it is safe to cache.
app.get("/api/renown/bootstrap", async (c) =>
	c.json(await readPortalBootstrap(), 200, {
		"Cache-Control": "public, max-age=10, stale-while-revalidate=30",
	})
);

// The signed-in player's own progression. Never cached.
app.get("/api/renown/me", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401, {
			"Cache-Control": "private, no-store",
		});
	}
	return c.json(
		await readPortalPersonal(session.user.id, session.user.name),
		200,
		{ "Cache-Control": "private, no-store" }
	);
});

app.get("/api/renown/portal", async (c) => {
	const config = await readRenownConfig();
	const baseSnapshot = getPortalSnapshot(new Date(), config);
	let snapshot = baseSnapshot;
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (session) {
		const steamId = await findSteamIdForUser(session.user.id);
		const latest = steamId
			? await findLatestServerProgress(steamId)
			: undefined;
		snapshot = {
			...baseSnapshot,
			defaultStats: latest
				? playerStatsFromProgress(latest)
				: baseSnapshot.defaultStats,
			profile: profileFromProgress(
				latest,
				session.user.name,
				baseSnapshot.profile
			),
			progression: latest
				? playerProgressionFromProgress(latest, baseSnapshot.season.passLevels)
				: baseSnapshot.progression,
		};
	}
	const rows = await readRecentRuns(12);
	const recentRuns = rows.length > 0 ? rows : snapshot.recentRuns;
	// A signed-in answer holds that player's progression, so a shared cache
	// must never store it.
	return c.json({ ...snapshot, recentRuns }, 200, {
		"Cache-Control": session
			? "private, no-store"
			: "public, max-age=30, stale-while-revalidate=60",
		Vary: "Cookie",
	});
});

// The playlist schedule: every playlist's current and next window. Public and
// identical for every visitor, so shared caches may hold it briefly.
app.get("/api/renown/playlists", async (c) => {
	const config = await readRenownConfig();
	return c.json(
		{
			generatedAt: new Date().toISOString(),
			modifiers: MODIFIERS,
			playlists: getPlaylistStates(new Date(), config),
		},
		200,
		{ "Cache-Control": "public, max-age=30, stale-while-revalidate=60" }
	);
});

// What a game server on a playlist should run now and load next. The plugin
// calls it at every map start with its current map and popfile. Public: it
// only exposes the schedule.
app.get("/api/renown/playlists/:playlistId/server", async (c) => {
	const playlistId = c.req.param("playlistId");
	const parsed = playlistServerQuerySchema.safeParse({
		map: c.req.query("map"),
		popfile: c.req.query("popfile"),
	});
	if (!parsed.success) {
		return c.json({ error: "Invalid playlist server query" }, 400);
	}
	const config = await readRenownConfig();
	const now = new Date();
	const state = isPlaylistId(playlistId)
		? getPlaylistStates(now, config).find(
				(entry) => entry.playlist.id === playlistId
			)
		: undefined;
	if (!(state && isPlaylistId(playlistId))) {
		return c.json({ error: "Unknown playlist" }, 404);
	}
	const map = parsed.data.map || null;
	const popfile = parsed.data.popfile || null;
	const entries = state.current.entries;
	const current =
		(popfile ? entries.find((entry) => entry.popfile === popfile) : undefined) ??
		(map ? entries.find((entry) => entry.mapId === map) : undefined);
	const next = getPlaylistNextMap(
		playlistId,
		now,
		{
			mapId: current?.mapId ?? map,
			popfile: current?.popfile ?? popfile,
		},
		config
	);
	const endsAt = Date.parse(state.current.endsAt);
	return c.json(
		{
			inWindow: Boolean(current),
			mode: current?.mode ?? state.playlist.mode,
			modifierCsv: state.current.modifiers.join(","),
			modifiers: state.current.modifiers,
			next: {
				mapId: next.entry.mapId,
				mode: next.entry.mode,
				popfile: next.entry.popfile,
				startWave: next.entry.startWave,
				title: next.entry.title,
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
});

app.get("/api/renown/leaderboards", async (c) => {
	const parsed = leaderboardQuerySchema.safeParse({
		map: c.req.query("map"),
		mode: c.req.query("mode"),
		scope: c.req.query("scope"),
	});
	if (!parsed.success) {
		return c.json({ error: "Invalid leaderboard query" }, 400);
	}
	const filter: Record<string, string> = {};
	if (parsed.data.map) {
		filter.mapId = parsed.data.map;
	}
	if (parsed.data.mode) {
		filter.mode = parsed.data.mode;
	}
	return c.json({
		entries: await readLeaderboardEntries(parsed.data.scope, filter),
		scope: parsed.data.scope,
	});
});

app.get("/api/renown/activity", async (c) =>
	c.json({ servers: await readActivityServers() })
);

app.get("/api/renown/runs", async (c) => {
	try {
		const rows = await client
			.collection("renown_run_sessions")
			.find({})
			.sort({ syncedAt: -1 })
			.limit(50)
			.toArray();
		const sessions = rows.map((row) => ({
			completed: row.completed === true,
			displayName:
				typeof row.displayName === "string"
					? row.displayName
					: `Steam ${typeof row.steamId === "string" ? row.steamId.slice(-6) : "player"}`,
			ducksEarned: typeof row.ducksEarned === "number" ? row.ducksEarned : 0,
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
		if (sessions.length > 0) {
			return c.json({ sessions });
		}
	} catch {
		// An empty response is truthful while the match collection is unavailable.
	}
	return c.json({ sessions: DEFAULT_RUNS });
});

app.get("/api/renown/match", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	const parsed = matchQuerySchema.safeParse({ runId: c.req.query("runId") });
	if (!parsed.success) {
		return c.json({ error: "Invalid match" }, 400);
	}
	const steamId = await findSteamIdForUser(session.user.id);
	if (!steamId) {
		return c.json({ error: "Steam account required" }, 409);
	}
	try {
		const rows = await client
			.collection("renown_run_sessions")
			.find({ runId: parsed.data.runId, steamId })
			.sort({ syncedAt: -1 })
			.limit(1)
			.toArray();
		const row = rows[0];
		if (!row) {
			return c.json({ error: "Match record not found" }, 404);
		}
		const latest = await findLatestServerProgress(steamId);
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
						typeof row.durationSeconds === "number" ? row.durationSeconds : 0,
					id: `${parsed.data.runId}-${steamId}`,
					mapId: typeof row.map === "string" ? row.map : "unknown",
					mission:
						typeof row.missionId === "string" ? row.missionId : "Operation",
					mode,
					serverLabel:
						typeof row.serverId === "string" ? row.serverId : "Renown server",
					stars: typeof row.stars === "number" ? row.stars : 0,
					stats,
					wave: typeof row.wave === "number" ? row.wave : 0,
					waveStars: Array.isArray(row.waveStars) ? row.waveStars : [],
				},
				stats,
			},
			200,
			{ "Cache-Control": "private, no-store" }
		);
	} catch {
		return c.json({ error: "Could not read match record" }, 503);
	}
});

app.get("/api/renown/profile", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	try {
		const stored = await client
			.collection<{
				_id: string;
				badges?: string[];
				ownedSpellItems?: string[];
				spellShards?: number;
				statDisplays?: string[];
			}>("renown_profiles")
			.findOne({ _id: session.user.id });
		const steamId = await findSteamIdForUser(session.user.id);
		const latest = steamId
			? await findLatestServerProgress(steamId)
			: undefined;
		const loadout = steamId
			? await client
					.collection<StoredSpellLoadout>("renown_spell_loadouts")
					.findOne({ _id: steamId })
			: undefined;
		return c.json({
			...DEFAULT_PROFILE,
			badges: stored?.badges ?? DEFAULT_PROFILE.badges,
			displayName: session.user.name || DEFAULT_PROFILE.displayName,
			ownedSpellItems:
				loadout?.ownedSpellItems ??
				stored?.ownedSpellItems ??
				DEFAULT_PROFILE.ownedSpellItems,
			spellShards:
				loadout?.spellShards ??
				stored?.spellShards ??
				latest?.xp?.spellShards ??
				DEFAULT_PROFILE.spellShards,
			statDisplays: stored?.statDisplays ?? DEFAULT_PROFILE.statDisplays,
		});
	} catch {
		return c.json({
			...DEFAULT_PROFILE,
			displayName: session.user.name || DEFAULT_PROFILE.displayName,
		});
	}
});

app.post("/api/renown/spell-shop/purchase", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Spell purchase payload must be JSON" }, 415);
	}
	const parsed = spellPurchaseSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid spell purchase" }, 400);
	}
	const item = SPELL_SHOP_ITEMS.find(
		(candidate) => candidate.id === parsed.data.itemId
	);
	if (!item || (item.targetSlot === "melee" && parsed.data.slot !== "melee")) {
		return c.json({ error: "Invalid spell item or weapon lane" }, 400);
	}

	try {
		const steamId = await findSteamIdForUser(session.user.id);
		if (!steamId) {
			return c.json(
				{ error: "Steam account required for spell imprints" },
				409
			);
		}
		const latest = await findLatestServerProgress(steamId);
		const syncedBalance = latest?.xp?.spellShards;
		if (typeof syncedBalance !== "number") {
			return c.json(
				{ error: "Play a Renown round before spending Spell Shards" },
				409
			);
		}

		const loadouts = client.collection<StoredSpellLoadout>(
			"renown_spell_loadouts"
		);
		await loadouts.createIndex({ _id: 1 }, { unique: true });
		await loadouts.updateOne(
			{ _id: steamId },
			{
				$setOnInsert: {
					ownedSpellItems: [],
					spellShards: syncedBalance,
					updatedAt: new Date(),
					weaponSpells: {
						melee: null,
						primary: null,
						secondary: null,
					},
				},
			},
			{ upsert: true }
		);
		const result = await loadouts.updateOne(
			{
				_id: steamId,
				ownedSpellItems: { $ne: item.id },
				spellShards: { $gte: item.costSpellShards },
			},
			{
				$addToSet: { ownedSpellItems: item.id },
				$inc: { spellShards: -item.costSpellShards },
				$set: {
					[`weaponSpells.${parsed.data.slot}`]: item.attributeName,
					updatedAt: new Date(),
				},
			}
		);
		if (result.matchedCount !== 1) {
			return c.json(
				{
					error:
						"Spell Shards are insufficient or the imprint is already owned",
				},
				409
			);
		}
		const updated = await loadouts.findOne({ _id: steamId });
		return c.json(
			{
				itemId: item.id,
				ownedSpellItems: updated?.ownedSpellItems ?? [],
				saved: true,
				slot: parsed.data.slot,
				spellShards: updated?.spellShards ?? 0,
			},
			202
		);
	} catch {
		return c.json({ error: "Could not persist spell imprint" }, 503);
	}
});

app.post("/api/renown/profile", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	const parsed = profileUpdateSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid profile layout" }, 400);
	}
	const allowedStats = new Set(
		DEFAULT_PROFILE.statDisplays
			.filter((display) => display.unlocked)
			.map((display) => display.key)
	);
	const allowedBadges = new Set(DEFAULT_PROFILE.badges);
	if (
		parsed.data.statDisplays.some((key) => !allowedStats.has(key as never)) ||
		parsed.data.badges.some((badge) => !allowedBadges.has(badge))
	) {
		return c.json(
			{ error: "Profile contains a locked display or unknown badge" },
			400
		);
	}
	try {
		await client
			.collection<{ _id: string; statDisplays: string[]; badges: string[] }>(
				"renown_profiles"
			)
			.updateOne(
				{ _id: session.user.id },
				{
					$set: {
						badges: parsed.data.badges,
						statDisplays: parsed.data.statDisplays,
						updatedAt: new Date(),
					},
				},
				{ upsert: true }
			);
	} catch {
		return c.json({ error: "Could not save profile layout" }, 503);
	}
	return c.json({ saved: true, ...parsed.data }, 202);
});

app.get("/api/renown/admin/config", async (c) => {
	if (!(await isRenownAdmin(c))) {
		return c.json({ error: "Admin role required" }, 403);
	}
	return c.json(await readRenownConfig());
});

app.get("/api/renown/server-config", async (c) => {
	if (
		!hasRenownSyncConfig() ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Server config endpoint is not configured" }, 503);
	}
	if (!isConfiguredServerId(c.req.query("serverId") ?? "")) {
		return c.json({ error: "Unknown sync server" }, 403);
	}
	const config = await readRenownConfig();
	return c.json(
		{
			contracts: config.contracts.map(serverContractDefinition),
			operation: config.operation,
			season: config.season,
		},
		200,
		{
			"Cache-Control": "no-store",
		}
	);
});

app.get("/api/renown/player-config", async (c) => {
	if (
		!hasRenownSyncConfig() ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Player config endpoint is not configured" }, 503);
	}
	const parsed = playerConfigQuerySchema.safeParse({
		serverId: c.req.query("serverId"),
		steamId: c.req.query("steamId"),
	});
	if (!(parsed.success && isConfiguredServerId(parsed.data.serverId))) {
		return c.json({ error: "Invalid player config request" }, 403);
	}
	try {
		const loadout = await client
			.collection<StoredSpellLoadout>("renown_spell_loadouts")
			.findOne({ _id: parsed.data.steamId });
		if (!loadout) {
			return c.json({ error: "No remote spell loadout" }, 404);
		}
		const allowedItems = new Set(SPELL_SHOP_ITEMS.map((item) => item.id));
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
			{ "Cache-Control": "no-store" }
		);
	} catch {
		return c.json({ error: "Could not read player config" }, 503);
	}
});

app.post("/api/renown/admin/config", async (c) => {
	if (!(await isRenownAdmin(c))) {
		return c.json({ error: "Admin role required" }, 403);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Config payload must be JSON" }, 415);
	}
	const parsed = adminConfigSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsed.success) {
		return c.json({ error: "Invalid admin configuration" }, 400);
	}
	try {
		await client.collection<StoredRenownConfig>("renown_game_config").updateOne(
			{ _id: "current" },
			{
				$set: {
					...parsed.data,
					updatedAt: new Date(),
				},
			},
			{ upsert: true }
		);
	} catch {
		return c.json({ error: "Could not persist admin configuration" }, 503);
	}
	invalidatePortalBootstrap();
	return c.json({ saved: true, ...parsed.data }, 202);
});

app.post("/api/renown/motd-ticket", async (c) => {
	if (
		!hasRenownSyncConfig() ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "MOTD ticket endpoint is not configured" }, 503);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "MOTD ticket payload must be JSON" }, 415);
	}
	const parsed = motdTicketRequestSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!(parsed.success && isConfiguredServerId(parsed.data.serverId))) {
		return c.json({ error: "Invalid MOTD ticket request" }, 400);
	}

	const ticket = `${crypto.randomUUID()}${crypto.randomUUID()}`;
	try {
		const collection = client.collection("renown_motd_tickets");
		await collection.createIndex({ tokenHash: 1 }, { unique: true });
		await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
		await collection.insertOne({
			createdAt: new Date(),
			expiresAt: new Date(Date.now() + 60_000),
			purpose: parsed.data.purpose,
			serverId: parsed.data.serverId,
			steamId: parsed.data.steamId,
			tokenHash: await hashMotdTicket(ticket),
			...(parsed.data.runId ? { runId: parsed.data.runId } : {}),
		});
	} catch {
		return c.json({ error: "Could not create MOTD ticket" }, 503);
	}

	return c.json({ ticket }, 201, { "Cache-Control": "no-store" });
});

app.post("/api/renown/server-heartbeat", async (c) => {
	if (
		!hasRenownSyncConfig() ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Heartbeat endpoint is not configured" }, 503);
	}
	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Heartbeat payload must be JSON" }, 415);
	}
	const parsed = serverHeartbeatSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!(parsed.success && isConfiguredServerId(parsed.data.serverId))) {
		return c.json({ error: "Invalid heartbeat server" }, 403);
	}
	try {
		const collection = client.collection("renown_server_heartbeats");
		await collection.createIndex({ serverId: 1 }, { unique: true });
		const syncedAt = Date.parse(parsed.data.syncedAt);
		if (
			!Number.isFinite(syncedAt) ||
			Math.abs(Date.now() - syncedAt) > 300_000
		) {
			return c.json({ error: "Heartbeat timestamp is not current" }, 400);
		}
		const existing = await collection.findOne(
			{ serverId: parsed.data.serverId },
			{ projection: { sequence: 1, syncedAt: 1 } }
		);
		if (
			existing &&
			typeof existing.sequence === "number" &&
			parsed.data.sequence <= existing.sequence &&
			existing.syncedAt instanceof Date &&
			existing.syncedAt.getTime() >= Date.now() - 180_000
		) {
			return c.json({ error: "Stale heartbeat" }, 409);
		}
		await collection.updateOne(
			{ serverId: parsed.data.serverId },
			{
				$set: {
					connectAddress: parsed.data.connectAddress || null,
					label: parsed.data.label,
					map: parsed.data.map,
					maxPlayers: parsed.data.maxPlayers,
					missionId: parsed.data.missionId,
					mode: parsed.data.mode,
					players: parsed.data.players,
					playlistId: parsed.data.playlistId ?? null,
					sequence: parsed.data.sequence,
					status: parsed.data.status,
					syncedAt: new Date(parsed.data.syncedAt),
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);
		invalidatePortalBootstrap();
		return c.json({ accepted: true }, 202);
	} catch {
		return c.json({ error: "Could not persist heartbeat" }, 503);
	}
});

app.post("/api/renown/server-sync", async (c) => {
	if (
		!hasRenownSyncConfig() ||
		c.req.header("authorization") !== `Bearer ${env.RENOWN_SYNC_TOKEN}`
	) {
		return c.json({ error: "Sync endpoint is not configured" }, 503);
	}

	if (
		!c.req.header("content-type")?.toLowerCase().startsWith("application/json")
	) {
		return c.json({ error: "Sync payload must be JSON" }, 415);
	}

	const body = await c.req.json().catch(() => null);
	const parsed = renownSyncPayloadSchema.safeParse(body);
	if (!parsed.success) {
		return c.json({ error: "Invalid sync payload" }, 400);
	}
	if (!isConfiguredServerId(parsed.data.serverId)) {
		return c.json({ error: "Unknown sync server" }, 403);
	}
	const configuredContractGoals = new Map<string, number>(
		(await readRenownConfig()).contracts.flatMap((contract) => {
			if (!contract.id) {
				return [];
			}
			return [[contract.id, serverContractDefinition(contract).target]];
		})
	);
	const semanticError = validateRenownSyncSemantics(
		parsed.data,
		configuredContractGoals
	);
	if (semanticError) {
		return c.json({ error: semanticError }, 400);
	}
	if (Math.abs(Date.now() - Date.parse(parsed.data.syncedAt)) > 300_000) {
		return c.json(
			{ error: "Sync timestamp is outside the accepted window" },
			409
		);
	}

	try {
		const collection = client.collection("renown_server_progress");
		await collection.createIndex({ serverId: 1, steamId: 1 }, { unique: true });
		const existing = await collection.findOne(
			{ serverId: parsed.data.serverId, steamId: parsed.data.steamId },
			{ projection: { sequence: 1 } }
		);
		if (
			existing &&
			typeof existing.sequence === "number" &&
			parsed.data.sequence <= existing.sequence
		) {
			return c.json({ error: "Stale sync snapshot" }, 409);
		}
		await collection.updateOne(
			{
				sequence: { $lt: parsed.data.sequence },
				serverId: parsed.data.serverId,
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					contracts: parsed.data.contracts,
					map: parsed.data.map,
					mode: parsed.data.mode,
					sequence: parsed.data.sequence,
					stats: parsed.data.stats,
					syncedAt: new Date(parsed.data.syncedAt),
					xp: parsed.data.xp,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);

		const leaderboard = client.collection("renown_leaderboard_entries");
		await leaderboard.createIndex(
			{ mapId: 1, mode: 1, scope: 1, steamId: 1 },
			{ unique: true }
		);
		await leaderboard.updateOne(
			{
				mapId: "global",
				mode: "global",
				scope: "season",
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
					unit: "level",
					updatedAt: new Date(),
					value: parsed.data.xp.seasonPassLevel,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);
		await leaderboard.updateOne(
			{
				mapId: "global",
				mode: "global",
				scope: "career",
				steamId: parsed.data.steamId,
			},
			{
				$set: {
					displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
					unit: "level",
					updatedAt: new Date(),
					value: parsed.data.xp.careerLevel,
				},
				$setOnInsert: { firstSeenAt: new Date() },
			},
			{ upsert: true }
		);

		if (parsed.data.run) {
			const sessions = client.collection("renown_run_sessions");
			await sessions.createIndex(
				{ runId: 1, serverId: 1, steamId: 1 },
				{ unique: true }
			);
			await sessions.updateOne(
				{
					runId: parsed.data.run.runId,
					serverId: parsed.data.serverId,
					steamId: parsed.data.steamId,
				},
				{
					$set: {
						completed: parsed.data.run.completed,
						displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
						ducksEarned: parsed.data.run.ducksEarned,
						durationSeconds: parsed.data.run.durationSeconds,
						map: parsed.data.map,
						missionId: parsed.data.run.missionId,
						mode: parsed.data.mode,
						playlistId: parsed.data.playlistId ?? null,
						stars: parsed.data.run.stars,
						stats: parsed.data.stats,
						syncedAt: new Date(parsed.data.syncedAt),
						wave: parsed.data.run.wave,
						waveStars: parsed.data.run.waveStars,
					},
					$setOnInsert: { firstSeenAt: new Date() },
				},
				{ upsert: true }
			);
			// Blitz starts at a late wave, so its waves and clear times are not
			// comparable with full runs and stay off those leaderboards.
			const rankedRun = parsed.data.playlistId !== "blitz";
			const runFilter = {
				mapId: parsed.data.map,
				mode: parsed.data.mode,
				scope: "wave",
				steamId: parsed.data.steamId,
			};
			const waveValue = parsed.data.run.wave;
			const existingWave = await leaderboard.findOne(runFilter);
			if (
				rankedRun &&
				(!existingWave ||
					typeof existingWave.value !== "number" ||
					waveValue > existingWave.value)
			) {
				await leaderboard.updateOne(
					runFilter,
					{
						$set: {
							displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
							unit: "waves",
							updatedAt: new Date(),
							value: waveValue,
						},
						$setOnInsert: { firstSeenAt: new Date() },
					},
					{ upsert: true }
				);
			}
			if (rankedRun && parsed.data.run.completed) {
				const missionFilter = {
					mapId: parsed.data.map,
					mode: parsed.data.mode,
					scope: "mission",
					steamId: parsed.data.steamId,
				};
				const existingMission = await leaderboard.findOne(missionFilter);
				if (
					!existingMission ||
					typeof existingMission.value !== "number" ||
					parsed.data.run.durationSeconds < existingMission.value
				) {
					await leaderboard.updateOne(
						missionFilter,
						{
							$set: {
								displayName: `Steam ${parsed.data.steamId.slice(-6)}`,
								unit: "seconds",
								updatedAt: new Date(),
								value: parsed.data.run.durationSeconds,
							},
							$setOnInsert: { firstSeenAt: new Date() },
						},
						{ upsert: true }
					);
				}
			}
		}
	} catch {
		return c.json({ error: "Could not persist sync payload" }, 503);
	}

	invalidatePortalBootstrap();
	return c.json(
		{ accepted: true, contracts: parsed.data.contracts.length },
		202
	);
});

const nativeAppUrl = "renown://";
const allowedNativeProtocols = new Set([
	"exp:",
	new URL(nativeAppUrl).protocol,
]);

app.get("/polar/success", (c) => {
	const requestUrl = new URL(c.req.url);
	const returnUrl = requestUrl.searchParams.get("returnUrl") || nativeAppUrl;

	let redirectUrl: URL;
	try {
		redirectUrl = new URL(returnUrl);
	} catch {
		return c.text("Invalid return URL", 400);
	}

	if (!allowedNativeProtocols.has(redirectUrl.protocol)) {
		return c.text("Invalid return URL", 400);
	}

	return c.redirect(redirectUrl.toString(), 302);
});

app.post("/ai", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session) {
		return c.json({ error: "Authentication required" }, 401);
	}
	const parsedBody = aiRequestSchema.safeParse(
		await c.req.json().catch(() => null)
	);
	if (!parsedBody.success) {
		return c.json({ error: "Invalid AI request" }, 400);
	}
	const uiMessages = parsedBody.data.messages;
	const ai = createAILogger(c.get("log"));
	const model = wrapLanguageModel({
		middleware: devToolsMiddleware(),
		model: google("gemini-2.5-flash"),
	});
	const result = streamText({
		messages: await convertToModelMessages(uiMessages),
		model: ai.wrap(model),
		telemetry: {
			integrations: [createEvlogIntegration(ai)],
			isEnabled: true,
		},
	});

	return createUIMessageStreamResponse({
		stream: toUIMessageStream({ stream: result.stream }),
	});
});

app.get("/", (c) => c.text("OK"));

app.get("/health", (c) =>
	c.json({ ok: true, service: "renown-server", time: new Date().toISOString() })
);

// Indexes for the public read paths (recent matches, live servers, ranked
// leaderboards, a player's latest progress). They are created in the
// background at start, so a slow database never delays the first answer.
async function ensureReadIndexes(): Promise<void> {
	const results = await Promise.allSettled([
		client.collection("renown_run_sessions").createIndex({ syncedAt: -1 }),
		client.collection("renown_server_heartbeats").createIndex({ syncedAt: -1 }),
		client.collection("renown_server_progress").createIndex({ syncedAt: -1 }),
		client
			.collection("renown_server_progress")
			.createIndex({ steamId: 1, syncedAt: -1 }),
		client
			.collection("renown_leaderboard_entries")
			.createIndex({ scope: 1, value: -1, updatedAt: 1 }),
	]);
	const failed = results.filter((result) => result.status === "rejected");
	if (failed.length > 0) {
		console.warn(`Renown could not create ${failed.length} read indexes`);
	}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	ensureReadIndexes().catch(() => undefined);
	serve({
		fetch: app.fetch,
		port: Number.parseInt(process.env.PORT ?? "3000", 10),
	});
}

export { invalidatePortalBootstrap };
export default app;
