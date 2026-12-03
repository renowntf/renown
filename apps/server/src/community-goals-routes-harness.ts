import { afterAll, beforeAll, beforeEach, setSystemTime } from "bun:test";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_ORIGIN,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// The app as the community goal route tests (community-goals-routes,
// community-goals-vote-routes, community-goals-wild-routes) load it, on a
// Wednesday in March 2027. Example data only: mercs, servers and dates are
// made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = TEST_SYNC_TOKEN;
export const ORIGIN = TEST_ORIGIN;
const testEnv = createTestEnv({
	STEAM_API_KEY: undefined as string | undefined,
});

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const {
	forgetCommunitySettling,
	settleCommunityGoal,
	settleCommunityGoals,
} = await import("./community-goals-store");
export const { request } = createRequests(app);

export const HOUR = 3_600_000;
/** A Wednesday in March 2027: no Admin or Smissmas goal runs. */
export const WEDNESDAY = Date.parse("2027-03-10T10:00:00.000Z");
export const MISSION = "mvm_decoy_intermediate";

export const db = {
	collection: (name: string) => database.collection(name),
} as unknown as Db;

export function setClock(ms: number) {
	setSystemTime(new Date(ms));
}

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

/**
 * Each community goal test file calls this once with its two mercs: mocks,
 * then a fresh database on the Wednesday before each test.
 */
export function useCommunityGoalRoutes(
	...mercs: { id: string; steamId: string }[]
): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		forgetCommunitySettling();
		setClock(WEDNESDAY);
		database.seed(
			"account",
			mercs.map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
	});
	afterAll(() => {
		setSystemTime();
	});
}
