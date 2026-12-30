import { beforeAll } from "bun:test";
import { z } from "zod";

import type { RenownSyncPayload } from "./renown-sync-schema";
import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";
import {
	createDownCollection,
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// The app as the Renown route tests (renown-*-routes, queue-*-routes,
// enlistment, live and contract points) load it: one fake database whose
// collections can be taken down, and the sync payload a game server sends.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// Collections that reject every call, as MongoDB does during an outage.
// "*" stands for all of them.
export const downCollections = new Set<string>();
export const collectionReads = new Map<string, number>();
export const syncToken = TEST_SYNC_TOKEN;
export const realFetch = globalThis.fetch;
export const testEnv = createTestEnv();

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

function collection(name: string) {
	collectionReads.set(name, (collectionReads.get(name) ?? 0) + 1);
	return downCollections.has("*") || downCollections.has(name)
		? createDownCollection()
		: database.collection(name);
}

function mockModules(): void {
	mockRouteModules({ collection, env: testEnv, session: () => authSession });
}
mockModules();

const { default: app, invalidatePortalBootstrap: invalidate } = await import(
	"./index"
);
export const invalidatePortalBootstrap = invalidate;
export const { queueTuning } = await import("./services/queue");
export const { forgetLevelPicks } = await import("./board-picks-store");
export const { postJson, request } = createRequests(app);

/**
 * Points the app at this harness again: a file that shares it calls this
 * first, as another test file of the same process may have mocked the
 * modules since, or have left a collection down.
 */
export function useRenownRoutes(): void {
	beforeAll(() => {
		downCollections.clear();
		mockModules();
	});
}

const modeSchema = z.enum(["rift", "expedition", "aot"]);
// Every field of game-data's ActivityServer and nothing else: strict, so a
// private heartbeat field (address, token) that leaks fails the test.
export const activityResponseSchema = z
	.object({
		servers: z.array(
			z
				.object({
					connectAddress: z.string().nullable(),
					heldSlots: z.number().optional(),
					id: z.string(),
					inProgress: z
						.object({ wave: z.number(), waves: z.number() })
						.strict()
						.nullable()
						.optional(),
					label: z.string(),
					location: z.string().nullable().optional(),
					mapId: z.string(),
					maxPlayers: z.number(),
					members: z.array(
						z.object({ displayName: z.string(), status: z.string() }).strict()
					),
					mission: z.string(),
					mode: modeSchema,
					pingUrl: z.string().nullable().optional(),
					players: z.number(),
					playlistId: z.string().optional(),
					serverType: z.string().optional(),
					status: z.enum(["live", "starting", "quiet"]),
				})
				.strict()
		),
	})
	.strict();
export const leaderboardResponseSchema = z
	.object({
		entries: z.array(
			z
				.object({
					classId: z.string().nullable().optional(),
					// The merc's shown country (country-boards.ts), null when none.
					country: z.string().nullable().optional(),
					displayName: z.string(),
					mapId: z.string(),
					mode: z.string(),
					rank: z.number(),
					steamId: z.string().optional(),
					unit: z.string(),
					value: z.number(),
				})
				.strict()
		),
		scope: z.enum(["wave", "mission", "season", "career"]),
	})
	.strict();

export const defaultRun: NonNullable<RenownSyncPayload["run"]> = {
	completed: false,
	ducksEarned: 2,
	durationSeconds: 600,
	missionId: "mvm-rottenburg-mission-1",
	runId: "mvm-rottenburg-run-1",
	stars: 2,
	wave: 4,
	waveStars: [1, 1, 2, 2],
};

export const defaultPayload: RenownSyncPayload = {
	contracts: [{ completed: false, id: "season-kill-feed", progress: 42 }],
	map: "mvm_rottenburg",
	mode: "rift",
	run: defaultRun,
	sequence: 1,
	serverId: "teufort-01",
	stats: { creditsCollected: 2200, kills: 42 },
	steamId: "76561198000000000",
	syncedAt: new Date().toISOString(),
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
		seasonXpForLevel: 12_750,
		seasonXpToNext: 13_500,
		spellShards: 96,
		teamSupport: 2840,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 0,
		weeklyBoostUnlocked: false,
		weeklyDailyStreak: 0,
		weeklyDailyStreakGoal: 3,
	},
};

export function makePayload(
	overrides: Partial<RenownSyncPayload> = {}
): RenownSyncPayload {
	return {
		...defaultPayload,
		...overrides,
		contracts: overrides.contracts ?? defaultPayload.contracts,
		run: overrides.run === undefined ? defaultPayload.run : overrides.run,
		stats: overrides.stats ?? defaultPayload.stats,
		syncedAt: new Date().toISOString(),
		xp: { ...defaultPayload.xp, ...overrides.xp },
	};
}

export function findLeaderboardEntry(
	scope: string
): FakeMongoDocument | undefined {
	return database
		.documents("renown_leaderboard_entries")
		.find((entry) => entry.scope === scope);
}

/** The reset before each "Renown route invariants" test. */
export function resetRouteInvariants(): void {
	database.clear();
	downCollections.clear();
	collectionReads.clear();
	authSession = null;
	testEnv.RENOWN_FLEET = "off";
	testEnv.RENOWN_WEB_SPELL_PURCHASES = "off";
	invalidatePortalBootstrap();
	forgetLevelPicks();
}
