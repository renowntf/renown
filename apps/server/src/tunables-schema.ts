import {
	BOSS_MECHANICS,
	type BossOverrides,
	COMMUNITY_STATS,
	TUNABLE_SECTIONS,
	type TunableOverrides,
	tunableFieldProblem,
	tunablesProblem,
	withoutRetiredTunables,
} from "@renown/game-data";
import { z } from "zod";

import { communityGoalSchema } from "./community-goal-schema";

// The admin config's `tunables` and `bossOverrides` (game-data tunables.ts
// and tunables-bosses.ts) as the API checks them. The tunable schema is built
// from the declarations: one strict object per section, one check per field
// with the field's own range, then the rules across fields. The boss layer
// reuses the community goal shapes; the rules of the fights it builds are
// checked with the whole config (schemas.ts), where the goal list is known.

function fieldSchema(
	field: (typeof TUNABLE_SECTIONS)[number]["fields"][number],
	name: string
) {
	return z
		.unknown()
		.superRefine((value, context) => {
			const problem = tunableFieldProblem(field, value, name);
			if (problem) {
				context.addIssue({ code: "custom", message: problem });
			}
		})
		.optional();
}

/**
 * Admin's tunables: known sections and keys only, each in its range. A key
 * a later build retired is dropped first, so a form that sends back a stored
 * config still carrying it saves.
 */
export const tunablesSchema = z
	.preprocess(
		withoutRetiredTunables,
		z
			.object(
				Object.fromEntries(
					TUNABLE_SECTIONS.map((section) => [
						section.id,
						z
							.object(
								Object.fromEntries(
									section.fields.map((field) => [
										field.key,
										fieldSchema(field, `${section.id}.${field.key}`),
									])
								)
							)
							.strict()
							.optional(),
					])
				)
			)
			.strict()
	)
	.superRefine((value, context) => {
		const problem = tunablesProblem(value);
		if (problem) {
			context.addIssue({ code: "custom", message: problem });
		}
	})
	.transform((value) => value as TunableOverrides);

// ---------- The boss layer ----------

const goal = communityGoalSchema.shape;
const id = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const bossId = z.string().regex(/^[a-z0-9_-]{1,96}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const stat = z.enum(COMMUNITY_STATS);
const className = z.string().max(16);

const phase = goal.phases.element;
const reward = goal.rewards.element;
const sabotageOrder = goal.sabotage.unwrap().shape.pool.element;

/** An optional mechanic: set or replaced, or null to take it out. */
function mechanic<T extends z.ZodType>(schema: T) {
	return schema.nullable().optional();
}

export const bossPatchSchema = z
	.object({
		boss: goal.boss
			.pick({
				badges: true,
				epithet: true,
				flavour: true,
				name: true,
				title: true,
			})
			.partial()
			.strict()
			.optional(),
		classResistance: mechanic(goal.classResistance.unwrap()),
		classWeakPoint: mechanic(goal.classWeakPoint.unwrap()),
		components: mechanic(goal.components.unwrap()),
		contributorTiers: goal.contributorTiers,
		counterattack: mechanic(goal.counterattack.unwrap()),
		critHours: mechanic(goal.critHours.unwrap()),
		hpMultiplier: z.number().finite().positive().max(100).optional(),
		killstreak: mechanic(goal.killstreak.unwrap()),
		maxHp: goal.maxHp.optional(),
		name: goal.name.optional(),
		objectives: z
			.object({
				perWeek: goal.objectives.shape.perWeek.optional(),
				pinned: goal.objectives.shape.pinned.optional(),
				pool: goal.objectives.shape.pool.optional(),
			})
			.strict()
			.optional(),
		orderEdits: z.record(id, sabotageOrder.partial()).optional(),
		penaltyName: goal.penaltyName,
		phaseEdits: z
			.record(z.string().regex(/^[1-8]$/), phase.partial())
			.optional(),
		phases: goal.phases.optional(),
		regenName: goal.regenName.optional(),
		regenPerHour: goal.regenPerHour.optional(),
		rewardEdits: z.record(id, reward.partial()).optional(),
		rewards: goal.rewards.optional(),
		sabotage: mechanic(goal.sabotage.unwrap()),
		secondWind: mechanic(goal.secondWind.unwrap()),
		sourceWeights: z
			.record(id, z.number().finite().nonnegative().max(1_000_000_000))
			.optional(),
		sources: goal.sources.optional(),
		uber: mechanic(goal.uber.unwrap()),
		voice: goal.voice,
		vote: mechanic(goal.vote.unwrap()),
	})
	.strict();

// Every optional mechanic of a goal is in the patch, so none is missed.
const PATCH_KEYS = new Set(Object.keys(bossPatchSchema.shape));
for (const key of BOSS_MECHANICS) {
	if (!PATCH_KEYS.has(key)) {
		throw new Error(`bossPatchSchema is missing ${key}`);
	}
}

const kitSchema = z
	.object({
		components: z
			.array(z.object({ id, name: text(64), stat }).strict())
			.min(1)
			.max(16)
			.optional(),
		counterattack: text(64).optional(),
		critHours: z
			.object({ announced: z.boolean(), name: text(64) })
			.strict()
			.optional(),
		escort: z
			.object({
				name: text(64),
				phase: z.number().int().min(0).max(7),
				sources: z.array(id).min(1).max(16),
			})
			.strict()
			.optional(),
		killstreak: z
			.object({ name: text(64), stat: z.union([stat, z.literal("damage")]) })
			.strict()
			.optional(),
		resist: z.array(className).min(1).max(9).optional(),
		secondWind: text(64).optional(),
		uber: z
			.object({
				class: className.optional(),
				label: text(160),
				name: text(64),
				stat,
			})
			.strict()
			.optional(),
		voice: goal.voice,
	})
	.strict();

export const customBossSchema = z
	.object({
		badges: z.array(z.string().max(200)).max(8).optional(),
		cadence: z.enum(["season", "weekly"]),
		enabled: z.boolean().optional(),
		epithet: z.string().max(120),
		flavour: z.string().max(600),
		id,
		kit: kitSchema,
		name: text(64),
		patch: bossPatchSchema.optional(),
		phaseLine: text(400),
		phaseName: text(64),
		robotId: id,
		title: text(64),
		weak: id,
		weakMultiplier: z.number().finite().nonnegative().max(100),
	})
	.strict();

export const bossOverridesSchema = z
	.object({
		bosses: z
			.record(
				bossId,
				z
					.object({
						enabled: z.boolean().optional(),
						patch: bossPatchSchema.optional(),
					})
					.strict()
			)
			.optional(),
		custom: z.array(customBossSchema).max(32).optional(),
		order: z
			.object({
				season: z.array(bossId).max(64).optional(),
				weekly: z.array(bossId).max(64).optional(),
			})
			.strict()
			.optional(),
		pins: z
			.array(
				z
					.object({
						at: z.string().max(10),
						bossId,
						cadence: z.enum(["season", "weekly"]),
					})
					.strict()
			)
			.max(200)
			.optional(),
	})
	.strict()
	.transform((value) => value as BossOverrides);

/** Plain words for one zod issue under `tunables` or `bossOverrides`. */
export function tunablesIssueMessage(issue: z.core.$ZodIssue): string {
	if (issue.code === "custom") {
		return issue.message;
	}
	const [root, ...rest] = issue.path.map(String);
	const where = rest.join(".");
	if (issue.code === "unrecognized_keys") {
		const keys = issue.keys.join(", ");
		if (root === "tunables") {
			return where
				? `Unknown tunable ${where}.${keys}`
				: `Unknown tunable section ${keys}`;
		}
		return `Unknown boss override field ${where ? `${where}.` : ""}${keys}`;
	}
	return root === "tunables"
		? `Invalid tunable ${where}`
		: `Invalid boss override ${where}: ${issue.message}`;
}
