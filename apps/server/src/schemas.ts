import type { AdminContractDefinition, PlaylistId } from "@renown/game-data";
import {
	CONTRACT_POINTS_MAX,
	contractPointsProblem,
	normalizeAdminContract,
	PLAYLIST_IDS,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { z } from "zod";

// The wire contract of the API. Every request body and query is checked
// against one of these before a handler reads it.

export const aiTextPartSchema = z
	.object({
		text: z.string().max(20_000),
		type: z.literal("text"),
	})
	.strict();
export const aiMessageSchema = z
	.object({
		id: z.string().max(128).optional(),
		parts: z.array(aiTextPartSchema).max(64),
		role: z.enum(["user", "assistant"]),
	})
	.passthrough();
export const aiRequestSchema = z
	.object({
		messages: z.array(aiMessageSchema).min(1).max(64),
	})
	.strict();
export const motdTicketRequestSchema = z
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
export const matchQuerySchema = z
	.object({
		runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
	})
	.strict();
export const playlistIdSchema = z.enum(
	PLAYLIST_IDS as unknown as [PlaylistId, ...PlaylistId[]]
);
export const queueJoinSchema = z
	.object({ playlistId: playlistIdSchema })
	.strict();
export const playlistServerQuerySchema = z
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
export const serverHeartbeatSchema = z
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
export const playerConfigQuerySchema = z
	.object({
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
	})
	.strict();
export const seasonConfigSchema = z
	.object({
		endDate: z.iso.date().nullable(),
		id: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		label: z.string().min(1).max(96),
		number: z.number().int().nonnegative().max(999),
		passLevels: z.number().int().min(1).max(100),
		startDate: z.iso.date(),
	})
	.strict();
export const contractDefinitionSchema = z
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
		parent: z
			.string()
			.regex(/^[a-z0-9_-]{1,64}$/)
			.optional(),
		points: z.number().int().min(1).max(CONTRACT_POINTS_MAX).optional(),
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
				"extractions",
				"haulBanked",
				"bestHaul",
			])
			.optional(),
		target: z.number().int().positive().max(1_000_000_000).optional(),
		title: z.string().min(1).max(96).optional(),
	})
	.strict();
export const seasonContractDefinitionSchema = contractDefinitionSchema
	.extend({ season: z.string().regex(/^[a-z0-9_-]{1,32}$/) })
	.strict();
export const masteryContractDefinitionSchema = contractDefinitionSchema
	.extend({
		bonusXp: z.number().int().nonnegative().max(1_000_000),
		className: z.string().min(1).max(32),
		masteryLevel: z.number().int().min(1).max(4),
		season: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		weaponName: z.string().min(1).max(64),
	})
	.strict();
export const passRewardItemSchema = z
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
export const seasonPassRewardSchema = z
	.object({
		free: passRewardItemSchema,
		level: z.number().int().min(1).max(100),
		premium: passRewardItemSchema,
	})
	.strict();
export const duckPassRewardSchema = z
	.object({
		ducksRequired: z.number().int().positive().max(1_000_000),
		elite: z.boolean(),
		level: z.number().int().min(1).max(100),
		reward: z.string().min(1).max(96),
	})
	.strict();
export const operationConfigSchema = z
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
export const featuredEventSchema = z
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

/** The admin config lists that hold contracts. */
const CONTRACT_LISTS = [
	"contracts",
	"masteryContracts",
	"seasonContracts",
] as const;

/** Points and objective rules for one list. A mastery bonusXp is a reward. */
function contractListProblem(
	entries: readonly (AdminContractDefinition & { bonusXp?: number })[]
): string | undefined {
	return contractPointsProblem(
		entries.map((entry) => {
			const contract = normalizeAdminContract(entry);
			return entry.bonusXp
				? {
						...contract,
						reward: { ...contract.reward, bonusXp: entry.bonusXp },
					}
				: contract;
		})
	);
}

export const adminConfigSchema = z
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
		for (const list of CONTRACT_LISTS) {
			const problem = contractListProblem(value[list]);
			if (problem) {
				context.addIssue({ code: "custom", message: problem, path: [list] });
			}
		}
	});

/** The points or objective problem that makes an admin config invalid. */
export function adminConfigContractsProblem(input: unknown): string | undefined {
	const parsed = adminConfigSchema.safeParse(input);
	if (parsed.success) {
		return undefined;
	}
	return parsed.error.issues.find(
		(issue) =>
			issue.code === "custom" &&
			issue.path.length === 1 &&
			CONTRACT_LISTS.some((list) => list === issue.path[0])
	)?.message;
}
export const leaderboardQuerySchema = z
	.object({
		map: z
			.string()
			.regex(/^[a-z0-9_]{1,64}$/)
			.optional(),
		mode: z.enum(["rift", "expedition", "aot"]).optional(),
		scope: z.enum(["wave", "mission", "season", "career"]).default("season"),
	})
	.strict();

export const profileUpdateSchema = z
	.object({
		badges: z.array(z.string().max(64)).max(5),
		statDisplays: z
			.array(z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/))
			.max(9),
	})
	.strict();
export const spellPurchaseSchema = z
	.object({
		itemId: z.string().regex(/^[a-z0-9-]{1,64}$/),
		slot: z.enum(["primary", "secondary", "melee"]),
	})
	.strict();

/** A scoreboard number. TF2 keeps them in 32-bit ints. */
const liveCount = z.number().int().min(0).max(2_147_483_647);

/** One merc or bot on the RED team, as the plugin's live report has it. */
export const liveMatchPlayerReportSchema = z
	.object({
		alive: z.boolean(),
		bot: z.boolean(),
		classId: z.enum(TF_CLASS_IDS).optional(),
		/** Only for mercs whose Renown record has loaded. */
		contracts: z
			.array(
				z
					.object({
						id: z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/),
						progress: liveCount,
						startProgress: liveCount,
					})
					.strict()
			)
			.max(24)
			.optional(),
		credits: liveCount,
		damage: liveCount,
		/** Expeditions only: bonus XP the merc carries and has not taken out. */
		haul: liveCount.optional(),
		healing: liveCount,
		/** Left out when the Steam name is not valid UTF-8. */
		name: z.string().max(128).optional(),
		seasonLevel: z.number().int().min(0).max(100_000).optional(),
		steamId: z
			.string()
			.regex(/^[0-9]{17}$/)
			.optional(),
		support: liveCount,
		tankDamage: liveCount,
		uid: z.number().int().min(1).max(2_147_483_647),
		xpEarned: liveCount.optional(),
	})
	.strict();

/** What a game server reports every few seconds while mercs are on it. */
export const liveMatchReportSchema = z
	.object({
		connectAddress: z.string().regex(/^[A-Za-z0-9._:-]{0,128}$/),
		ducksEarned: z.number().int().min(0).max(1000),
		/** Expeditions only. A plugin older than extraction does not send it. */
		extraction: z
			.object({
				closesAt: z.iso.datetime().optional(),
				inWaves: z.number().int().min(0).max(50),
				open: z.boolean(),
			})
			.strict()
			.optional(),
		label: z.string().min(1).max(96),
		map: z.string().regex(/^[a-z0-9_]{1,64}$/),
		maxPlayers: z.number().int().min(1).max(32),
		missionId: z.string().max(96),
		mode: z.enum(["rift", "expedition", "aot"]),
		phase: z.enum(["setup", "wave", "won", "lost"]),
		players: z.array(liveMatchPlayerReportSchema).max(32),
		playlistId: playlistIdSchema.optional(),
		robotsLeft: z.number().int().min(0).max(100_000).optional(),
		robotsTotal: z.number().int().min(0).max(100_000).optional(),
		runId: z.string().max(128),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		startedAt: z.iso.datetime(),
		syncedAt: z.iso.datetime(),
		wave: z.number().int().min(0).max(10_000),
		waves: z.number().int().min(1).max(10_000).optional(),
		waveStars: z.array(z.number().int().min(0).max(5)).max(256),
	})
	.strict();
export type LiveMatchReport = z.infer<typeof liveMatchReportSchema>;

export type LeaderboardScope = z.infer<typeof leaderboardQuerySchema>["scope"];
