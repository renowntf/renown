import {
	CLASS_MASTERY_CONTRACTS,
	CONTRACTS,
	DEFAULT_STATS,
	findMapById,
	findMissionWaves,
	getCasualProgression,
	MAX_SERVER_CONTRACTS,
	MASTERY_CONTRACTS,
	SEASON_CONTRACTS,
} from "@renown/game-data";
import { z } from "zod";

/** Counts by key, with a limit on how many keys one report can carry. */
function tokenCounts(key: RegExp, maxKeys: number) {
	return z
		.record(
			z.string().regex(key),
			z.number().int().nonnegative().max(1_000_000)
		)
		.refine((counts) => Object.keys(counts).length <= maxKeys);
}

export const renownSyncPayloadSchema = z
	.object({
		contracts: z
			.array(
				z
					.object({
						completed: z.boolean(),
						id: z.string().regex(/^[a-z0-9_-]{1,64}$/),
						progress: z.number().int().nonnegative().max(1_000_000_000),
					})
					.strict()
			)
			.max(MAX_SERVER_CONTRACTS),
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
		playlistId: z
			.enum(["missions", "expeditions", "blitz", "elite"])
			.optional(),
		run: z
			.object({
				completed: z.boolean(),
				ducksEarned: z.number().int().nonnegative().max(5),
				durationSeconds: z.number().int().nonnegative().max(31_536_000),
				missionId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
				runId: z.string().regex(/^[a-z0-9_-]{1,64}$/),
				stars: z.number().int().min(0).max(5),
				wave: z.number().int().nonnegative().max(10_000),
				waveStars: z.array(z.number().int().min(0).max(5)).max(10),
			})
			.strict()
			.optional(),
		sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
		serverId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
		stats: z
			.record(
				z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/),
				z.number().int().nonnegative().max(1_000_000_000)
			)
			.refine((stats) => Object.keys(stats).length <= 32),
		steamId: z.string().regex(/^(?:[0-9]{17}|STEAM_[0-5]:[01]:[0-9]+)$/),
		syncedAt: z.iso.datetime(),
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
	// Class mastery contracts are tracked on every game server.
	...CLASS_MASTERY_CONTRACTS.map((contract): [string, { goal: number }] => [
		contract.id ?? "",
		{ goal: contract.goal ?? 0 },
	]),
]);
const allowedStatKeys = new Set(Object.keys(DEFAULT_STATS));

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
		const goal = definition?.goal ?? configuredGoal ?? 0;
		if (contract.progress > goal) {
			return "Contract progress exceeds its goal";
		}
		if (contract.completed !== (contract.progress === goal)) {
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
}
