import { afterAll, beforeEach, expect, setSystemTime } from "bun:test";
import {
	type AchievementProgress,
	type AchievementStrike,
} from "@renown/game-data";
import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";
import { syncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, stats and dates below are made up.

export const database = createFakeMongoClient();
export let authSession: TestSession | null = null;

export function setAuthSession(value: typeof authSession): void {
	authSession = value;
}
/** When set, every read or write of the coins fails. */
export let coinsDown = false;

export function setCoinsDown(value: typeof coinsDown): void {
	coinsDown = value;
}

function coins() {
	const collection = database.collection("renown_achievement_coins");
	const guard = <A extends unknown[], R>(run: (...args: A) => R) => {
		return (...args: A): R => {
			if (coinsDown) {
				throw new Error("Example outage");
			}
			return run(...args);
		};
	};
	return {
		...collection,
		find: guard(collection.find),
		updateOne: guard(collection.updateOne),
	};
}

function mockModules(): void {
	mockRouteModules({
		collection: (name) =>
			name === "renown_achievement_coins" ? coins() : database.collection(name),
		env: createTestEnv(),
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
export const { getJson, request } = createRequests(app);

export const START = Date.parse("2026-11-20T12:00:00.000Z");
/** The API's clock, moved a minute on for every sync. */
export let clock = START;
let sequence = 0;

export const ada = {
	id: "coin-merc-1",
	name: "Example Striker",
	steamId: "76561198000005001",
};
export const ben = {
	id: "coin-merc-2",
	name: "Example Bystander",
	steamId: "76561198000005002",
};

const baseXp = syncXp(0);

function syncBody(
	fields: Partial<RenownSyncPayload> = {}
): Record<string, unknown> {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		contracts: [],
		map: "mvm_decoy",
		mode: "rift",
		sequence,
		serverId: "teufort-01",
		stats: {},
		steamId: ada.steamId,
		syncedAt: new Date(clock).toISOString(),
		xp: baseXp,
		...fields,
	};
}

interface SyncAnswer {
	accepted?: boolean;
	achievements?: AchievementStrike[];
	contracts?: number;
	error?: string;
}

/** Sends a sync that must be accepted, and answers its new coins. */
export async function sync(
	fields: Partial<RenownSyncPayload> = {}
): Promise<AchievementStrike[]> {
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify(syncBody(fields)),
		headers: {
			authorization: `Bearer ${TEST_SYNC_TOKEN}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as SyncAnswer;
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	expect(data.accepted).toBe(true);
	expect(Array.isArray(data.achievements)).toBe(true);
	return data.achievements ?? [];
}

export async function progressOf(
	steamId: string
): Promise<AchievementProgress> {
	return (
		await getJson<AchievementProgress>(
			`/api/renown/achievements/player/${steamId}`
		)
	).data;
}

export function entry(progress: AchievementProgress, id: string) {
	const found = progress.achievements.find((item) => item.id === id);
	if (!found) {
		throw new Error(`No achievement ${id}`);
	}
	return found;
}

export function useAchievementsRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		coinsDown = false;
		sequence = 0;
		clock = START;
		setSystemTime(new Date(clock));
		database.seed("account", [
			{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
			{ accountId: ben.steamId, providerId: "steam", userId: ben.id },
		]);
	});

	afterAll(() => {
		setSystemTime();
	});
}
