import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import {
	DEFAULT_ADMIN_CONFIG,
	passForSeason,
	resolveSeason,
} from "@renown/game-data";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_ORIGIN,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";
import { seasonSyncXp } from "./test-helpers/sync-payload";

// The app as the season pass route tests (season-pass-routes,
// season-pass-claim-routes) load it, on the automated season schedule.
// Example data only: the mercs, servers, XP and dates below are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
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
export const { request } = createRequests(app);

export const merc = {
	id: "pass-merc-1",
	name: "Example Merc",
	steamId: "76561198000044001",
};
export const EMAIL_ONLY = { id: "pass-email-only", name: "Example Email" };

// The monthly chain from August 2026 (test-helpers/seasons.ts): November 2026
// is Season 3, December 2026 is Season 4 (Smissmas).
export const NOVEMBER = Date.parse("2026-11-20T12:00:00.000Z");
export const LAST_NOVEMBER_MINUTE = Date.parse("2026-11-30T23:59:00.000Z");
export const DECEMBER = Date.parse("2026-12-01T00:05:00.000Z");
export const JANUARY = Date.parse("2027-01-02T12:00:00.000Z");
/** The API's clock. */
export let clock = NOVEMBER;
let sequence = 0;

export function setClock(ms: number): void {
	clock = ms;
	setSystemTime(new Date(ms));
}

/** Signs a test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

interface PassSyncNews {
	level: number;
	waiting: number;
}

/** A game server syncs the merc's season XP; answers the pass news. */
export async function sync(
	seasonXp: number,
	seasonNumber: number
): Promise<PassSyncNews | null> {
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			seasonNumber,
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: seasonSyncXp(seasonXp),
		}),
		headers: {
			authorization: `Bearer ${TEST_SYNC_TOKEN}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as {
		error?: string;
		seasonPass?: PassSyncNews | null;
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data.seasonPass ?? null;
}

export interface PassAnswer {
	claimed: string[];
	items: {
		cosmeticId: string;
		kind: string;
		label: string;
		quality: string;
		rewardId: string;
		season: string;
	}[];
	level: number;
	premium: boolean;
	premiumColumn: string;
	seasonId: string;
	theme: string;
	xp: number;
	xpToNext: number;
}

export async function pass(): Promise<PassAnswer> {
	const response = await request("/api/renown/season-pass");
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("no-store");
	return (await response.json()) as PassAnswer;
}

export async function claim(
	rewardId: unknown
): Promise<{ data: PassAnswer & { error?: string }; status: number }> {
	const response = await request("/api/renown/season-pass/claim", {
		body: JSON.stringify({ rewardId }),
		headers: { "content-type": "application/json", origin: TEST_ORIGIN },
		method: "POST",
	});
	return {
		data: (await response.json()) as PassAnswer & { error?: string },
		status: response.status,
	};
}

/** The pass the site draws for the season in force at `at`. */
export function sitePass(at: number) {
	return passForSeason(resolveSeason(MONTHLY_FROM_AUGUST, new Date(at)));
}

export function rewardAt(at: number, level: number, kind: string) {
	const found = sitePass(at).rewards.find(
		(reward) =>
			reward.track === "free" && reward.level === level && reward.kind === kind
	);
	if (!found) {
		throw new Error(`No ${kind} at level ${level}`);
	}
	return found;
}

export function wallet() {
	return database
		.documents("renown_cosmetics")
		.find((doc) => doc._id === merc.steamId) as
		| { metalScrap?: number; owned?: string[] }
		| undefined;
}

/** Each season pass test file calls this once: mocks, a fresh state per test. */
export function mountSeasonPassRoutes(): void {
	beforeAll(mockModules);
	beforeEach(async () => {
		database.clear();
		authSession = null;
		sequence = 0;
		setClock(NOVEMBER);
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
		]);
		await database.collection("renown_game_config").insertOne({
			...DEFAULT_ADMIN_CONFIG,
			_id: "current",
			season: MONTHLY_FROM_AUGUST,
		});
	});
	afterAll(() => {
		setSystemTime();
	});
}
