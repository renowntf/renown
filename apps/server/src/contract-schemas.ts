import type { AdminContractDefinition } from "@renown/game-data";
import {
	CONTRACT_POINTS_MAX,
	contractPointsProblem,
	normalizeAdminContract,
} from "@renown/game-data";
import { z } from "zod";

import { mapIdSchema, shortIdSchema } from "./schema-fields";

// The contract lists of the admin config (admin-config-schema.ts): plain,
// season and mastery contracts, and the points rules every list keeps.

/** The stats a contract can count. */
const CONTRACT_STAT_KEYS = [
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
] as const;

/** What finishing a contract pays. */
const contractRewardSchema = z
	.object({
		badge: z.string().max(96),
		bonusXp: z.number().int().nonnegative().max(1_000_000),
		cosmetic: z.string().max(96),
		title: z.string().max(96),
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
			// A game server keeps 159 characters: room for "a|b|c" lists.
			.record(z.string().regex(/^[a-z0-9_]{1,32}$/), z.string().max(159))
			.default({}),
		goal: z.number().int().positive().max(1_000_000_000).optional(),
		id: z.string().regex(/^[a-z0-9_-]{1,96}$/),
		map: z
			.string()
			.regex(/^[a-z0-9_*]{1,64}$/)
			.optional(),
		mapId: mapIdSchema.optional(),
		mission: z.string().max(96).optional(),
		mode: z.enum(["any", "rift", "expedition", "aot"]).default("rift"),
		parent: z
			.string()
			.regex(/^[a-z0-9_-]{1,96}$/)
			.optional(),
		points: z.number().int().min(1).max(CONTRACT_POINTS_MAX).optional(),
		progress: z.number().int().nonnegative().max(1_000_000_000).default(0),
		reward: contractRewardSchema.optional(),
		rewards: contractRewardSchema.optional(),
		statKey: z.enum(CONTRACT_STAT_KEYS).optional(),
		target: z.number().int().positive().max(1_000_000_000).optional(),
		title: z.string().min(1).max(96).optional(),
	})
	.strict();
export const seasonContractDefinitionSchema = contractDefinitionSchema
	.extend({ season: shortIdSchema })
	.strict();
export const masteryContractDefinitionSchema = contractDefinitionSchema
	.extend({
		bonusXp: z.number().int().nonnegative().max(1_000_000),
		className: z.string().min(1).max(32),
		masteryLevel: z.number().int().min(1).max(4),
		season: shortIdSchema,
		weaponName: z.string().min(1).max(64),
	})
	.strict();

/** The admin config lists that hold contracts. */
export const CONTRACT_LISTS = [
	"contracts",
	"masteryContracts",
	"seasonContracts",
] as const;

/** Points and objective rules for one list. A mastery bonusXp is a reward. */
export function contractListProblem(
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
