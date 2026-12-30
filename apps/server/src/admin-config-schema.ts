import {
	bossOverridesProblems,
	DEFAULT_COMMUNITY_GOALS,
	DEFAULT_OPERATION_CONFIG,
	DEFAULT_SEASON,
	effectiveTunables,
	MAX_PASS_LEVELS,
} from "@renown/game-data";
import { z } from "zod";

import { communityGoalListSchema } from "./community-goal-schema";
import { whatFieldNeeds } from "./config-issue-words";
import {
	CONTRACT_LISTS,
	contractDefinitionSchema,
	contractListProblem,
	masteryContractDefinitionSchema,
	seasonContractDefinitionSchema,
} from "./contract-schemas";
import {
	gameModeSchema,
	mapIdSchema,
	playlistIdSchema,
	shortIdSchema,
} from "./schema-fields";
import {
	bossOverridesSchema,
	tunablesIssueMessage,
	tunablesSchema,
} from "./tunables-schema";

// The admin config Admin saves (routes/admin.ts) and the store reads back
// (store.ts), with the rules that span more than one of its fields.

export const seasonConfigSchema = z
	.object({
		endDate: z.iso.date().nullable(),
		id: shortIdSchema,
		label: z.string().min(1).max(96),
		// "automated" starts a new season every calendar month from startDate.
		mode: z.enum(["manual", "automated"]).default("manual"),
		number: z.number().int().nonnegative().max(999),
		passLevels: z.number().int().min(1).max(MAX_PASS_LEVELS),
		// The season pass's premium column (Renown Plus); absent is hidden.
		// See SeasonConfig.premiumColumn in game-data. "preview" (the old
		// greyed column) still loads from a saved config and reads as hidden.
		premiumColumn: z
			.enum(["hidden", "preview", "on"])
			.transform((mode) => (mode === "preview" ? "hidden" : mode))
			.optional(),
		startDate: z.iso.date(),
		// The season's holiday dress; see SeasonConfig.theme in game-data.
		theme: z
			.enum(["auto", "foundry", "halloween", "summer", "winter"])
			.optional(),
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
export const operationConfigSchema = z
	.object({
		dailyExpeditionCount: z.number().int().min(1).max(2),
		// Read by nothing: playlists turn over at 09:00 UTC, 5 pm SGT
		// (game-data ROTATION_RESET_HOUR_UTC). Kept so a saved config that
		// still has it passes this strict schema.
		dailyResetHourUtc: z.number().int().min(0).max(23).optional(),
		maxPlayers: z.number().int().min(1).max(10),
		minPlayers: z.number().int().min(1).max(10),
		rotationPool: z.enum(["aot", "mixed", "stock"]),
		weeklyMissionCount: z.number().int().min(1).max(5),
		// Read by nothing: weeks always start Tuesday 00:00 UTC
		// (game-data lib/rotation-calendar.ts). Kept so a saved config that
		// still has it passes this strict schema.
		weeklyResetDayUtc: z.number().int().min(0).max(6).optional(),
	})
	.strict();
export const featuredEventSchema = z
	.object({
		description: z.string().min(1).max(256),
		endsAt: z.iso.datetime(),
		id: z.string().regex(/^[a-z0-9_-]{1,64}$/),
		label: z.string().min(1).max(96),
		mapId: mapIdSchema,
		mode: gameModeSchema,
		multiplier: z.number().int().min(1).max(4),
	})
	.strict();

// Map and mission pool lists in the admin config.
const mapIdListSchema = z.array(mapIdSchema).max(512).default([]);
const missionIdListSchema = z
	.array(z.string().regex(/^[a-z0-9_+.-]{1,96}$/))
	.max(1024)
	.default([]);

export const adminConfigSchema = z
	.object({
		// Birthdays (birthday-store.ts): the gift crate, cake from friends and
		// Team Fortress's party on 24 August ("auto" by the date).
		birthdays: z
			.object({
				enabled: z.boolean(),
				tfParty: z.enum(["auto", "off", "on"]),
			})
			.strict()
			.default({ enabled: true, tfParty: "auto" }),
		// Community goals (community-goals-store.ts) in place of the
		// defaults. Absent keeps the defaults; the rotation fills the rest.
		communityGoals: communityGoalListSchema.optional(),
		contracts: z.array(contractDefinitionSchema).max(512).default([]),
		// The retired Duck Pass: a config saved before still passes, and the
		// value is dropped.
		duckPassRewards: z
			.unknown()
			.optional()
			.transform(() => undefined),
		enabledAotRouteIds: z
			.array(z.string().regex(/^[a-z0-9_-]{1,96}$/))
			.max(128)
			.default([]),
		// Season lineup maps and missions (season-community-maps.ts) Admin
		// switched off; they join the pool otherwise.
		disabledMapIds: mapIdListSchema,
		disabledMissionIds: missionIdListSchema,
		enabledMapIds: mapIdListSchema,
		enabledMissionIds: missionIdListSchema,
		enabledPlaylistIds: z.array(playlistIdSchema).max(16).default([]),
		featuredEvent: featuredEventSchema.nullable().default(null),
		mapContracts: z
			.record(
				mapIdSchema,
				z.array(z.string().regex(/^[a-z0-9_-]{1,64}$/)).max(128)
			)
			.default({}),
		masteryContracts: z
			.array(masteryContractDefinitionSchema)
			.max(128)
			.default([]),
		// Absent: game-data's defaults, the same ones a config that was never
		// saved gets, so a stored config without them follows the season in force.
		operation: operationConfigSchema.default(() => ({
			...DEFAULT_OPERATION_CONFIG,
		})),
		season: seasonConfigSchema.default(() =>
			seasonConfigSchema.parse(DEFAULT_SEASON)
		),
		seasonContracts: z
			.array(seasonContractDefinitionSchema)
			.max(512)
			.default([]),
		seasonPassRewards: z.array(seasonPassRewardSchema).max(100).default([]),
		// Tunables (game-data tunables.ts) and the boss layer
		// (tunables-bosses.ts). Absent leaves the stored ones as they are.
		tunables: tunablesSchema.optional(),
		bossOverrides: bossOverridesSchema.optional(),
	})
	.strict()
	.superRefine((value, context) => {
		if (value.bossOverrides) {
			// The fights the boss layer builds, by the community goal rules.
			for (const problem of bossOverridesProblems(
				value.bossOverrides,
				value.communityGoals ?? DEFAULT_COMMUNITY_GOALS,
				effectiveTunables(value)
			)) {
				context.addIssue({
					code: "custom",
					message: problem,
					path: ["bossOverrides"],
				});
			}
		}
		if (value.operation.minPlayers > value.operation.maxPlayers) {
			context.addIssue({
				code: "custom",
				message: "Minimum mercs cannot be more than Maximum mercs",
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
					"Tick at least as many AOT routes as there are Weekly Missions",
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

/** What the Playlists page calls its numbers. */
const FIELD_NAMES: Readonly<Record<string, string>> = {
	"operation.dailyExpeditionCount": "Daily Expeditions",
	"operation.maxPlayers": "Maximum mercs",
	"operation.minPlayers": "Minimum mercs",
	"operation.weeklyMissionCount": "Weekly Missions",
};

/** Why an admin config is refused, in words: the rule it breaks, or the
 * field that is not right. A contract list comes first, then a tunable or a
 * boss, then the rest in order. */
export function adminConfigProblem(
	issues: readonly z.core.$ZodIssue[]
): string {
	const contracts = issues.find(
		(issue) =>
			issue.code === "custom" &&
			issue.path.length === 1 &&
			CONTRACT_LISTS.some((list) => list === issue.path[0])
	);
	if (contracts) {
		return contracts.message;
	}
	const tuned = issues.find(
		({ path }) => path[0] === "tunables" || path[0] === "bossOverrides"
	);
	if (tuned) {
		return tunablesIssueMessage(tuned);
	}
	const [first] = issues;
	if (!first) {
		return "Invalid admin configuration";
	}
	if (first.code === "custom") {
		return first.message;
	}
	const path = first.path.map(String);
	if (first.code === "unrecognized_keys") {
		return `Unknown setting ${[...path, first.keys.join(", ")].join(".")}`;
	}
	const field = path.join(".");
	const name = FIELD_NAMES[field] ?? (field || "The configuration");
	return `${name} is not right. ${whatFieldNeeds(first)}`.trimEnd();
}
