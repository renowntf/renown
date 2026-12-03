import {
	COMMUNITY_STATS,
	MVM_MISSIONS,
	MVM_ROBOTS,
	validateCommunityGoal,
} from "@renown/game-data";
import { z } from "zod";

// The shape of a community goal (game-data community-goals.ts) as Admin
// sends it in the config. Shape first, then validateCommunityGoal for the
// rules (phase order, sources named, missions and robots that exist).

const id = z.string().regex(/^[a-z0-9_-]{1,64}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const share = z.number().min(0).max(1);
const count = z.number().finite().nonnegative().max(1_000_000_000);
const hours = z
	.number()
	.finite()
	.nonnegative()
	.max(24 * 400);
const stat = z.enum(COMMUNITY_STATS);
const missionId = z.string().regex(/^[a-z0-9_-]{1,96}$/);
const multiplier = z.number().finite().nonnegative().max(100);
/** Windows a week (Crit Hours, ÜberCharges) and their length, in hours. */
const weekHours = z
	.number()
	.finite()
	.nonnegative()
	.max(24 * 7);
/** A class as the plugin names it; validateCommunityGoal checks it is one. */
const className = z.string().max(16);

const voiceLine = z.object({ by: text(64), line: text(400) }).strict();

const objective = z
	.object({
		damageOnDone: count,
		dueAfterHours: hours,
		goal: count,
		healOnMiss: count,
		id,
		missionPool: z.array(missionId).max(64).optional(),
		scope: missionId.optional(),
		stat,
		title: text(160),
	})
	.strict();

const sabotage = objective
	.extend({
		bulletin: text(400),
		opensAfterHours: hours,
		regenMultiplier: z.number().finite().nonnegative().max(100),
	})
	.strict();

const phase = z
	.object({
		armor: z.number().finite(),
		at: z.number().finite(),
		escort: z
			.object({
				bonus: count,
				healPerHour: count,
				hp: count,
				name: text(64),
				sources: z.array(id).max(32),
			})
			.strict()
			.optional(),
		lastStand: z
			.object({
				bonus: count,
				finalHours: hours.optional(),
				name: text(64),
				stat,
			})
			.strict()
			.optional(),
		line: z.string().max(400),
		name: text(64),
		penaltyMultiplier: z.number().finite().nonnegative().max(100).optional(),
		plates: z
			.object({
				hp: count,
				name: text(64),
				otherShare: share,
				sources: z.array(id).max(32),
			})
			.strict()
			.optional(),
		regenMultiplier: z.number().finite().nonnegative().max(100),
		voice: voiceLine.optional(),
		weakPoints: z
			.record(id, z.number().finite().nonnegative().max(100))
			.optional(),
	})
	.strict();

const reward = z
	.object({
		closeShare: share.optional(),
		description: text(400),
		earlyHours: hours.optional(),
		id,
		itemId: z
			.string()
			.regex(/^[a-z0-9_-]{1,96}$/)
			.optional(),
		kind: z.enum(["banner", "nameplate", "title", "trophy", "xp"]),
		minDamage: count.optional(),
		name: text(96),
		overkill: count.optional(),
		top: z.number().int().positive().max(1000).optional(),
		when: z.enum(["always", "close", "defeat", "early", "overkill"]),
		who: z.enum(["everyone", "top"]),
		// The most XP one community reward pays.
		xp: z.number().int().nonnegative().max(25_000).optional(),
	})
	.strict();

const voiceCue = z.enum([
	"component-broken",
	"counterattack",
	"crit-hours",
	"defeated",
	"escaped",
	"escort",
	"escort-down",
	"killstreak",
	"killstreak-ended",
	"objective-done",
	"objective-missed",
	"plates-broken",
	"repair",
	"sabotage",
	"second-wind",
	"second-wind-stopped",
	"start",
	"uber",
	"uber-faded",
	"uber-popped",
	"vote",
]);

const classMultiplier = z
	.object({
		classes: z.array(className).min(1).max(9),
		multiplier,
	})
	.strict();

const component = z
	.object({
		bonus: count,
		goal: count,
		id,
		name: text(64),
		stat,
	})
	.strict();

export const communityGoalSchema = z
	.object({
		boss: z
			.object({
				badges: z.array(z.string().max(200)).max(8).optional(),
				epithet: z.string().max(120),
				flavour: z.string().max(600),
				name: text(64),
				robotId: id,
				title: text(64),
			})
			.strict(),
		cadence: z.enum(["season", "weekly"]),
		classResistance: classMultiplier.optional(),
		classWeakPoint: classMultiplier.optional(),
		components: z
			.object({ pool: z.array(component).max(64) })
			.strict()
			.optional(),
		contributorTiers: z
			.array(
				z
					.object({
						id,
						metal: z.enum(["australium", "bronze", "gold", "silver"]),
						minDamage: count,
						name: text(64),
						xp: z.number().int().nonnegative().max(25_000),
					})
					.strict()
			)
			.max(8)
			.optional(),
		counterattack: z
			.object({
				heal: count,
				minDamage: count,
				name: text(64).optional(),
			})
			.strict()
			.optional(),
		critHours: z
			.object({
				announced: z.boolean().optional(),
				hours: weekHours,
				multiplier,
				name: text(64).optional(),
				perWeek: weekHours,
			})
			.strict()
			.optional(),
		enabled: z.boolean(),
		endsAt: z.iso.datetime(),
		id,
		killstreak: z
			.object({
				announceEvery: z.number().finite().nonnegative().max(1000).optional(),
				max: multiplier,
				min: count,
				name: text(64).optional(),
				stat: z.union([stat, z.literal("damage")]),
				step: multiplier,
			})
			.strict()
			.optional(),
		maxHp: z.number().finite().positive().max(1_000_000_000),
		name: text(96),
		objectives: z
			.object({
				perWeek: z.number().int().nonnegative().max(16),
				pinned: z.array(objective).max(16),
				pool: z.array(objective).max(64),
			})
			.strict(),
		penaltyName: z.string().max(96).optional(),
		phases: z.array(phase).min(1).max(8),
		regenName: text(96),
		regenPerHour: count,
		rewards: z.array(reward).max(32),
		sabotage: z
			.object({ chance: share, pool: z.array(sabotage).max(16) })
			.strict()
			.optional(),
		secondWind: z
			.object({
				below: share,
				healTo: share,
				name: text(64).optional(),
				orderId: id.optional(),
			})
			.strict()
			.optional(),
		seed: text(96),
		sources: z
			.array(
				z
					.object({
						id,
						label: text(96),
						missionId: missionId.optional(),
						rotate: z
							.object({
								count: z.number().int().nonnegative().max(16),
								pool: z.array(missionId).max(128),
							})
							.strict()
							.optional(),
						stat,
						unit: z.tuple([text(48), text(48)]),
						verb: text(48),
						weight: count,
					})
					.strict()
			)
			.min(1)
			.max(32),
		startsAt: z.iso.datetime(),
		theme: z.enum(["foundry", "halloween", "summer", "winter"]).optional(),
		uber: z
			.object({
				class: className.optional(),
				goal: count,
				hours: weekHours,
				label: text(160),
				name: text(64).optional(),
				perWeek: weekHours,
				stat,
			})
			.strict()
			.optional(),
		voice: z.partialRecord(voiceCue, z.array(voiceLine).max(16)).optional(),
		vote: z
			.object({
				hours: hours,
				pool: z
					.array(
						z
							.object({
								damageMultiplier: z.number().finite().nonnegative().max(100),
								id,
								line: text(400),
								name: text(64),
								regenMultiplier: z.number().finite().nonnegative().max(100),
							})
							.strict()
					)
					.max(16),
			})
			.strict()
			.optional(),
	})
	.strict();

const KNOWN = {
	missionIds: MVM_MISSIONS.map((mission) => mission.id),
	robotIds: MVM_ROBOTS.map((robot) => robot.id),
};

/** Admin's community goal list: each goal's shape, its rules, unique ids. */
export const communityGoalListSchema = z
	.array(communityGoalSchema)
	.max(64)
	.superRefine((goals, context) => {
		const seen = new Set<string>();
		goals.forEach((goal, index) => {
			if (seen.has(goal.id)) {
				context.addIssue({
					code: "custom",
					message: `Community goal ${goal.id} twice`,
					path: [index, "id"],
				});
			}
			seen.add(goal.id);
			for (const problem of validateCommunityGoal(goal, KNOWN)) {
				context.addIssue({
					code: "custom",
					message: `Community goal ${goal.id}: ${problem}`,
					path: [index],
				});
			}
		});
	});
