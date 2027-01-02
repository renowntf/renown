import {
	CHARGE_MASTERY_CONTRACTS,
	CLASS_MASTERY_CONTRACTS,
	CONTRACTS,
	DEFAULT_STATS,
	findMapById,
	findMissionWaves,
	GAUNTLET_SEED_PATTERN,
	getCasualProgression,
	LEVEL_CLASSES,
	MASTERY_CONTRACTS,
	MAX_SERVER_CONTRACTS,
	type MasteryClassId,
	MVM_STAT_KEYS,
	parseMasteryContractId,
	RUN_STAT_KEYS,
	SEASON_CONTRACTS,
	TF_CLASS_IDS,
} from "@renown/game-data";
import { z } from "zod";

import { headSackReportSchema } from "./head-sack";
import { runAfkSchema } from "./run-afk-schema";
import { runCanteensSchema } from "./run-canteens-schema";
import { aotSideSchema, playlistIdSchema } from "./schemas";
import { tfLoadoutReportSchema } from "./tf-loadout-schema";

/** Counts by key, with a limit on how many keys one report can carry. */
function tokenCounts(key: RegExp, maxKeys: number) {
	return z
		.record(
			z.string().regex(key),
			z.number().int().nonnegative().max(1_000_000)
		)
		.refine((counts) => Object.keys(counts).length <= maxKeys);
}

/** MvM upgrades bought for one item or for the merc: name and level. */
const upgradeBuys = z
	.array(
		z
			.object({
				id: z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_ ]{0,63}$/),
				level: z.number().int().min(1).max(99),
			})
			.strict()
	)
	.max(24);

/** A lifetime figure per class, keyed by the nine class ids (levels.ts). */
function perClass(max: number) {
	return z
		.object(
			Object.fromEntries(
				LEVEL_CLASSES.map(({ id }) => [
					id,
					z.number().int().nonnegative().max(max).optional(),
				])
			) as Record<MasteryClassId, z.ZodOptional<z.ZodNumber>>
		)
		.strict();
}

export const renownSyncPayloadSchema = z
	.object({
		// Levels (levels-store.ts): seconds played and XP earned per class,
		// for life. Optional: an older plugin sends neither, and its sync
		// then keeps and pays no levels.
		classSeconds: perClass(315_360_000).optional(),
		classXp: perClass(2_000_000_000).optional(),
		contracts: z
			.array(
				z
					.object({
						completed: z.boolean(),
						// Long enough for a robot bounty's bonus objective id.
						id: z.string().regex(/^[a-z0-9_-]{1,96}$/),
						// The plugin's own number of the period this progress
						// belongs to (GetContractPeriod): the UTC day, the week
						// or the season. The API pays by it
						// (contract-payout-period.ts). Optional: an older plugin
						// sends none.
						period: z
							.number()
							.int()
							.nonnegative()
							.max(1_000_000_000)
							.optional(),
						progress: z.number().int().nonnegative().max(1_000_000_000),
					})
					.strict()
			)
			.max(MAX_SERVER_CONTRACTS),
		// The robot heads of a run that ended with the merc in it, until the
		// API answers for them (head-sack.ts). Optional: only then, and an
		// older plugin sends none.
		heads: headSackReportSchema.optional(),
		// What the player owns on this game server. Optional: a plugin older
		// than this field does not send it.
		inventory: z
			.object({
				equippedSpell: z
					.string()
					.regex(/^[a-z_]{1,32}$/)
					.nullable(),
				spellTokens: tokenCounts(/^[a-z_]{1,32}$/, 16),
				tokens: tokenCounts(
					/^(?:class|weapon):(?:freelance|mercenary|commando|elite):[a-z]{3,10}$/,
					64
				),
			})
			.strict()
			.optional(),
		map: z.string().regex(/^[a-z0-9_]{1,64}$/),
		mode: z.enum(["rift", "expedition", "aot"]),
		// The class the merc is on right now, for the squad lineup of a party.
		// Optional: an older plugin, or a merc still choosing, sends none.
		playerClass: z.enum(TF_CLASS_IDS).optional(),
		playlistId: playlistIdSchema.optional(),
		run: z
			.object({
				// The merc's AFK time (run-afk.ts); only sent when there is some.
				afk: runAfkSchema.optional(),
				// The side of an AOT mission (#177); MvM sends none.
				aotSide: aotSideSchema.optional(),
				canteens: runCanteensSchema.optional(),
				// The merc's part in the run, for the squad on the end screen:
				// class, damage, healing and robots destroyed. Optional: a
				// plugin older than these fields sends none.
				classId: z.enum(TF_CLASS_IDS).optional(),
				// `completed` is the squad's result. `completedRun` is this merc's:
				// true only when they cleared every wave of the run's route
				// (on RED from each wave's start to its clear). Optional: an
				// older plugin sends neither it nor `wavesCompleted`, and the
				// squad's result then stands for every merc, as before.
				completed: z.boolean(),
				completedRun: z.boolean().optional(),
				damage: z.number().int().nonnegative().max(2_147_483_647).optional(),
				// Gauntlet: the waves the squad had cleared when this merc's
				// run ended (the Gauntlet board's depth). Optional: other runs
				// and an older plugin send none; a Gauntlet run then counts
				// the merc's own cleared waves.
				depth: z.number().int().nonnegative().max(10_000).optional(),
				ducksEarned: z.number().int().nonnegative().max(5),
				durationSeconds: z.number().int().nonnegative().max(31_536_000),
				healing: z.number().int().nonnegative().max(2_147_483_647).optional(),
				// True when a cheat was used in the run (timer-invalid.ts): it is
				// kept, but counts as no clear and no record (#485). Optional: a
				// run without one, and an older plugin, send none.
				invalid: z.boolean().optional(),
				// The fewest mercs on RED for a wave played short-handed
				// (short-handed.ts). Optional, like `shortHanded`.
				lowestTeamSize: z.number().int().min(0).max(10).optional(),
				missionId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
				// A won Raid, Escort, Civilian or Defend the Fort run, for a
				// merc there from its start: the squad's run and its time. It is
				// apart from `completed`, as the run plays one wave of a mission
				// and clears none (#948). Optional: only sent for such a win.
				objectiveWin: z
					.object({
						runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
						seconds: z.number().int().positive().max(31_536_000),
					})
					.strict()
					.optional(),
				// An older plugin still sends it. Taken, never kept (#147).
				peakThreat: z.number().optional(),
				robots: z.number().int().nonnegative().max(1_000_000).optional(),
				runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
				// The merc's scoreboard for this run (mvm-stats.ts
				// RUN_STAT_KEYS). Optional: an older plugin sends none.
				scoreboard: z
					.partialRecord(
						z.enum(RUN_STAT_KEYS),
						z.number().int().nonnegative().max(2_147_483_647)
					)
					.optional(),
				// Gauntlet on a generated mission: its seed (game-data
				// gauntlet-seed.ts), shown on the board. Optional: a stock
				// mission and an older plugin send none.
				seed: z.string().regex(GAUNTLET_SEED_PATTERN).optional(),
				// True when a wave of the run was played with a seat empty
				// (short-handed.ts). Optional: an older plugin sends none.
				shortHanded: z.boolean().optional(),
				// The squad's run and its waves, by a plugin from #1202 on.
				squadRun: z
					.object({
						runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
						waves: z.number().int().nonnegative().max(10_000),
					})
					.strict()
					.optional(),
				// The most mercs on RED at once in the run (Big Squad: 7 to
				// 10). Optional: an older plugin sends none.
				squadSize: z.number().int().min(1).max(10).optional(),
				stars: z.number().int().min(0).max(5),
				wave: z.number().int().nonnegative().max(10_000),
				// The class each of `wavesCompleted` was cleared as, in the same
				// order (class-clears.ts); null where it is not known. Optional:
				// an older plugin sends none, and only mission class clears pay.
				waveClasses: z
					.array(z.enum(TF_CLASS_IDS).nullable())
					.max(128)
					.optional(),
				waveStars: z.array(z.number().int().min(0).max(5)).max(128),
				// The waves this merc cleared in the run, in order.
				wavesCompleted: z
					.array(z.number().int().min(1).max(10_000))
					.max(128)
					.optional(),
			})
			.strict()
			.optional(),
		// The season the game server counts this merc's season XP and season
		// contracts in. Older plugins leave it out; the API then assumes the
		// season in force.
		seasonNumber: z.number().int().nonnegative().max(100_000).optional(),
		// Season XP past season level 100 this season (`xp.season` stays at
		// level 100): it makes season stars. Optional, like classXp.
		seasonOvertimeXp: z
			.number()
			.int()
			.nonnegative()
			.max(2_000_000_000)
			.optional(),
		sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		// The older stats are 32-bit counters in the plugin; the MvM stats
		// (mvm-stats.ts) are 64-bit totals, kept exact up to 2^53 - 1. An
		// older plugin sends none of those. See validateRenownSyncSemantics.
		stats: z
			.record(
				z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/),
				z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
			)
			.refine((stats) => Object.keys(stats).length <= 96),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
		// The Rush and Storm bonus this merc earned per event and session, a
		// running total with Unix seconds of the first and last bonus. The
		// API checks each against the real event and pays it (surge-claims.ts).
		// Optional: an older plugin sends none.
		surges: z
			.array(
				z
					.object({
						firstAt: z.number().int().nonnegative().max(4_102_444_800),
						id: z.string().regex(/^[a-z]{3,5}-[0-9]{8}-[0-9]{1,4}$/),
						kind: z.enum(["double_xp", "overcharge"]),
						lastAt: z.number().int().nonnegative().max(4_102_444_800),
						xp: z.number().int().nonnegative().max(100_000),
					})
					.strict()
			)
			.max(4)
			.optional(),
		syncedAt: z.iso.datetime(),
		// The TF2 items the merc wears on their class, read at spawn: what
		// the site's Loadout shows when their Steam backpack is private.
		// Optional: an older plugin sends none. See tf-loadout-schema.ts.
		tfLoadout: tfLoadoutReportSchema.optional(),
		// The MvM upgrades the merc ended a run with, at mission end, by
		// TF2's attribute names. Optional: an older plugin sends none.
		upgrades: z
			.object({
				classId: z.enum(TF_CLASS_IDS),
				player: upgradeBuys,
				weapons: z
					.object({
						building: upgradeBuys.optional(),
						melee: upgradeBuys.optional(),
						pda: upgradeBuys.optional(),
						pda2: upgradeBuys.optional(),
						primary: upgradeBuys.optional(),
						secondary: upgradeBuys.optional(),
					})
					.strict(),
			})
			.strict()
			.optional(),
		xp: z
			.object({
				career: z.number().int().nonnegative().max(1_000_000_000),
				careerGrade: z.enum([
					"Civilian",
					"Freelance",
					"Mercenary",
					"Commando",
					"Assassin",
					"Elite",
				]),
				careerLevel: z.number().int().nonnegative().max(100_000),
				careerRank: z.number().int().positive().max(1200),
				careerTier: z.number().int().positive().max(8),
				careerXpForLevel: z.number().int().nonnegative().max(455_500),
				careerXpToNext: z.number().int().nonnegative().max(455_500),
				season: z.number().int().nonnegative().max(1_000_000_000),
				seasonGrade: z.enum([
					"Civilian",
					"Freelance",
					"Mercenary",
					"Commando",
					"Assassin",
					"Elite",
				]),
				seasonLevel: z.number().int().nonnegative().max(100),
				seasonPassLevel: z.number().int().nonnegative().max(100),
				seasonTier: z.number().int().positive().max(8),
				seasonXpForLevel: z.number().int().nonnegative().max(455_500),
				seasonXpToNext: z.number().int().nonnegative().max(455_500),
				spellShards: z.number().int().nonnegative().max(1_000_000_000),
				teamSupport: z.number().int().nonnegative().max(1_000_000_000),
				weeklyBoostBank: z.number().int().nonnegative().max(100_000),
				weeklyBoostConsumed: z.number().int().nonnegative().max(100_000),
				weeklyBoostUnlocked: z.boolean(),
				weeklyDailyStreak: z.number().int().nonnegative().max(7),
				weeklyDailyStreakGoal: z.number().int().positive().max(7),
			})
			.strict(),
	})
	.strict();

export type RenownSyncPayload = z.infer<typeof renownSyncPayloadSchema>;

const contractById = new Map<string, { goal: number }>([
	...[...CONTRACTS, ...SEASON_CONTRACTS, ...MASTERY_CONTRACTS].map(
		(contract): [string, { goal: number }] => [contract.id, contract]
	),
	// Class and charged robot mastery is tracked on every game server.
	...[...CLASS_MASTERY_CONTRACTS, ...CHARGE_MASTERY_CONTRACTS].map(
		(contract): [string, { goal: number }] => [
			contract.id ?? "",
			{ goal: contract.goal ?? 0 },
		]
	),
]);
const allowedStatKeys = new Set([
	...Object.keys(DEFAULT_STATS),
	...MVM_STAT_KEYS,
]);
const mvmStatKeys = new Set<string>(MVM_STAT_KEYS);

export function validateRenownSyncSemantics(
	payload: RenownSyncPayload,
	configuredContractGoals?: ReadonlyMap<string, number>
): string | undefined {
	const map = findMapById(payload.map);
	if (!(map && map.modes.includes(payload.mode))) {
		return "Map and mode do not match a registered Renown map";
	}

	if (Object.keys(payload.stats).some((key) => !allowedStatKeys.has(key))) {
		return "Snapshot contains an unsupported stat key";
	}
	// The older stats are 32-bit in the plugin, which stops them there.
	if (
		Object.entries(payload.stats).some(
			([key, value]) => !mvmStatKeys.has(key) && value > 2_147_483_647
		)
	) {
		return "Snapshot contains a stat past its counter";
	}
	if (payload.xp.weeklyBoostConsumed > payload.xp.weeklyBoostBank) {
		return "Weekly XP boost consumption exceeds its bank";
	}
	if (!payload.xp.weeklyBoostUnlocked && payload.xp.weeklyBoostConsumed > 0) {
		return "Weekly XP boost cannot be consumed before its daily streak unlocks";
	}
	if (payload.xp.weeklyDailyStreak > payload.xp.weeklyDailyStreakGoal) {
		return "Weekly daily streak exceeds its goal";
	}
	const career = getCasualProgression(payload.xp.career);
	if (
		payload.xp.careerLevel !== career.level ||
		payload.xp.careerRank !== career.rank ||
		payload.xp.careerTier !== career.tier ||
		payload.xp.careerGrade !== career.grade ||
		payload.xp.careerXpForLevel !== career.xpForLevel ||
		payload.xp.careerXpToNext !== career.xpToNext
	) {
		return "Career level data does not match the Casual XP curve";
	}
	const season = getCasualProgression(payload.xp.season);
	if (
		payload.xp.seasonLevel !== Math.min(100, season.level) ||
		payload.xp.seasonPassLevel !== Math.min(100, season.level) ||
		payload.xp.seasonTier !== season.tier ||
		payload.xp.seasonGrade !== season.grade ||
		payload.xp.seasonXpForLevel !== season.xpForLevel ||
		payload.xp.seasonXpToNext !== season.xpToNext
	) {
		return "Season level data does not match the Casual XP curve";
	}

	const seenContracts = new Set<string>();
	for (const contract of payload.contracts) {
		if (seenContracts.has(contract.id)) {
			return "Snapshot contains duplicate contracts";
		}
		seenContracts.add(contract.id);
		const definition = contractById.get(contract.id);
		const configuredGoal = configuredContractGoals?.get(contract.id);
		if (!definition && configuredGoal === undefined) {
			return "Snapshot contains an unknown contract";
		}
		// The game server counts to the configured goal, which staff can change.
		const goal = configuredGoal ?? definition?.goal ?? 0;
		if (contract.progress > goal) {
			return "Contract progress exceeds its goal";
		}
		// A mastery rank done at an older, lower target stays done (#216), so
		// its progress may stand below the goal of today.
		const doneBefore =
			contract.completed && parseMasteryContractId(contract.id) !== null;
		if (!doneBefore && contract.completed !== (contract.progress === goal)) {
			return "Contract completion state does not match progress";
		}
	}
	// A mission from the catalogs is complete at its own last wave; Workshop
	// missions have as few as three. Any other mission keeps the rule of eight.
	if (
		payload.run &&
		payload.run.completed &&
		payload.mode === "rift" &&
		payload.run.wave < (findMissionWaves(payload.run.missionId) ?? 8)
	) {
		return "A completed Mission must report all of its waves";
	}
	if (payload.run && payload.run.ducksEarned !== payload.run.stars) {
		return "Run ducks must match its star rating";
	}
	if (payload.run && payload.run.waveStars.length > payload.run.wave) {
		return "Run contains more wave ratings than waves reached";
	}
	if (payload.run?.completedRun && !payload.run.completed) {
		return "A merc cannot complete a run the squad did not complete";
	}
	const waves = payload.run?.wavesCompleted;
	if (
		payload.run &&
		waves &&
		waves.some(
			(wave, index) =>
				wave > payload.run!.wave || (index > 0 && wave <= waves[index - 1]!)
		)
	) {
		return "Completed waves must be in order and within the waves reached";
	}
	const classes = payload.run?.waveClasses;
	if (classes && classes.length !== (waves?.length ?? -1)) {
		return "Wave classes must match the completed waves one for one";
	}
}

type RunReport = NonNullable<RenownSyncPayload["run"]>;

/**
 * Whether the run counts as completed for the merc who sent it. A plugin
 * that reports `completedRun` decides it by the waves the merc was there for
 * from start to clear; an older one did not, and the squad's result stands.
 * A run marked invalid is completed for nobody.
 */
export function mercCompletedRun(run: RunReport): boolean {
	if (run.invalid) {
		return false;
	}
	return run.completedRun ?? run.completed;
}

/** Whether the merc cleared at least one wave of the run. */
export function mercClearedAWave(run: RunReport): boolean {
	if (run.wavesCompleted !== undefined) {
		return run.wavesCompleted.length > 0 || mercCompletedRun(run);
	}
	return run.completed || run.waveStars.length > 0;
}

/**
 * Whether the merc's wave reached counts for the wave record: they cleared
 * every wave before it (all of them in a completed run). A report without
 * `wavesCompleted` counts, as before. A run marked invalid holds none.
 */
export function mercHoldsWaveRecord(run: RunReport): boolean {
	if (run.invalid) {
		return false;
	}
	if (run.wavesCompleted === undefined || mercCompletedRun(run)) {
		return true;
	}
	if (run.completed) {
		return false;
	}
	const cleared = new Set(run.wavesCompleted);
	for (let wave = 1; wave < run.wave; wave++) {
		if (!cleared.has(wave)) {
			return false;
		}
	}
	return true;
}
