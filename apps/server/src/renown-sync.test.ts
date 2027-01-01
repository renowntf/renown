import { describe, expect, test } from "bun:test";

import {
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "./renown-sync-schema";

const validPayload = {
	contracts: [{ completed: false, id: "season-kill-feed", progress: 42 }],
	map: "mvm_rottenburg",
	mode: "rift" as const,
	run: {
		completed: false,
		ducksEarned: 2,
		durationSeconds: 600,
		missionId: "mvm-route",
		runId: "mvm_rottenburg-1",
		stars: 2,
		wave: 4,
		waveStars: [1, 1, 2, 2],
	},
	sequence: 1,
	serverId: "teufort-01",
	stats: { creditsCollected: 2200, kills: 42 },
	steamId: "76561198000000000",
	syncedAt: "2026-08-31T06:30:00.000Z",
	xp: {
		career: 26_250,
		careerGrade: "Freelance",
		careerLevel: 32,
		careerRank: 32,
		careerTier: 1,
		careerXpForLevel: 26_250,
		careerXpToNext: 27_500,
		season: 12_750,
		seasonGrade: "Civilian",
		seasonLevel: 18,
		seasonPassLevel: 18,
		seasonTier: 1,
		spellShards: 96,
		seasonXpForLevel: 12_750,
		seasonXpToNext: 13_500,
		teamSupport: 2840,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 42_400,
		weeklyBoostUnlocked: true,
		weeklyDailyStreak: 3,
		weeklyDailyStreakGoal: 3,
	},
};

describe("Renown server sync payload", () => {
	test("accepts a picker-attributed stat snapshot", () => {
		const parsed = renownSyncPayloadSchema.safeParse(validPayload);
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(validateRenownSyncSemantics(parsed.data)).toBeUndefined();
		}
	});

	test("accepts the extraction stats and still refuses an unknown one", () => {
		const extraction = renownSyncPayloadSchema.safeParse({
			...validPayload,
			stats: { bestHaul: 1240, extractions: 3, haulBanked: 2900 },
		});
		expect(extraction.success).toBe(true);
		if (extraction.success) {
			expect(validateRenownSyncSemantics(extraction.data)).toBeUndefined();
		}
		const unknown = renownSyncPayloadSchema.safeParse({
			...validPayload,
			stats: { haulStolen: 1 },
		});
		expect(unknown.success).toBe(true);
		if (unknown.success) {
			expect(validateRenownSyncSemantics(unknown.data)).toBe(
				"Snapshot contains an unsupported stat key"
			);
		}
	});

	test("rejects unsafe server identifiers and negative progress", () => {
		expect(
			renownSyncPayloadSchema.safeParse({
				...validPayload,
				serverId: "../../etc",
			}).success
		).toBe(false);
		expect(
			renownSyncPayloadSchema.safeParse({
				...validPayload,
				contracts: [{ completed: false, id: "season-kill-feed", progress: -1 }],
			}).success
		).toBe(false);
	});

	test("rejects unknown fields instead of silently accepting them", () => {
		expect(
			renownSyncPayloadSchema.safeParse({
				...validPayload,
				secret: "should-not-pass",
			}).success
		).toBe(false);
	});

	test("rejects an unknown contract or impossible progress", () => {
		const unknownContract = renownSyncPayloadSchema.safeParse({
			...validPayload,
			contracts: [{ completed: false, id: "unknown", progress: 0 }],
		});
		expect(unknownContract.success).toBe(true);
		if (unknownContract.success) {
			expect(validateRenownSyncSemantics(unknownContract.data)).toBe(
				"Snapshot contains an unknown contract"
			);
		}
	});

	test("a mastery rank done at an older target is accepted, others must match", () => {
		const answerFor = (contract: {
			completed: boolean;
			id: string;
			progress: number;
		}) => {
			const parsed = renownSyncPayloadSchema.safeParse({
				...validPayload,
				contracts: [contract],
			});
			expect(parsed.success).toBe(true);
			return parsed.success && validateRenownSyncSemantics(parsed.data);
		};
		const id = "class-mastery-pyro-1";
		expect(answerFor({ completed: true, id, progress: 100 })).toBeUndefined();
		expect(answerFor({ completed: false, id, progress: 100 })).toBeUndefined();
		const mismatch = "Contract completion state does not match progress";
		expect(answerFor({ completed: false, id, progress: 750 })).toBe(mismatch);
		expect(
			answerFor({ completed: true, id: "season-kill-feed", progress: 1 })
		).toBe(mismatch);
	});

	test("a contract is checked against the goal staff gave it", () => {
		const goals: ReadonlyMap<string, number> = new Map([
			["season-kill-feed", 5],
		]);
		const rows = [
			[true, 5, undefined],
			[false, 4, undefined],
			[false, 6, "Contract progress exceeds its goal"],
		] as const;
		for (const [completed, progress, answer] of rows) {
			const parsed = renownSyncPayloadSchema.safeParse({
				...validPayload,
				contracts: [{ completed, id: "season-kill-feed", progress }],
			});
			expect(parsed.success).toBe(true);
			if (parsed.success) {
				expect(validateRenownSyncSemantics(parsed.data, goals)).toBe(answer);
			}
		}
	});

	test("requires the daily streak before a weekly boost bank can be consumed", () => {
		const parsed = renownSyncPayloadSchema.safeParse({
			...validPayload,
			xp: {
				...validPayload.xp,
				weeklyBoostConsumed: 1,
				weeklyBoostUnlocked: false,
			},
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(validateRenownSyncSemantics(parsed.data)).toBe(
				"Weekly XP boost cannot be consumed before its daily streak unlocks"
			);
		}
	});

	test("rejects fabricated level and tier fields", () => {
		const parsed = renownSyncPayloadSchema.safeParse({
			...validPayload,
			xp: { ...validPayload.xp, careerLevel: 31 },
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(validateRenownSyncSemantics(parsed.data)).toBe(
				"Career level data does not match the Casual XP curve"
			);
		}
	});

	test("past the eighth tier a career stays at level 150", () => {
		const check = (level: Partial<typeof validPayload.xp>) =>
			validateRenownSyncSemantics(
				renownSyncPayloadSchema.parse({
					...validPayload,
					xp: {
						...validPayload.xp,
						career: 8 * 455_500 + 1,
						careerTier: 8,
						...level,
					},
				})
			);
		expect(
			check({
				careerGrade: "Elite",
				careerLevel: 150,
				careerRank: 1200,
				careerXpForLevel: 455_500,
				careerXpToNext: 455_500,
			})
		).toBeUndefined();
		// Starting again at level 1 is refused, so the game must not do it.
		expect(
			check({
				careerGrade: "Civilian",
				careerLevel: 1,
				careerRank: 1051,
				careerXpForLevel: 0,
				careerXpToNext: 750,
			})
		).toBe("Career level data does not match the Casual XP curve");
	});
});
