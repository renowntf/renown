import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { type LevelsAnswer, SEASON_CAP_XP } from "@renown/game-data";

import type { LevelNews } from "./levels-store";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
} from "./test-helpers/route-app";
import { syncXp } from "./test-helpers/sync-payload";

// Season stars of a merc who earns season XP on more than one game server
// (#1154). Example data only: the merc, servers and dates below are made up.

const database = createFakeMongoClient();
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => null,
});

const { default: app } = await import("./index");
const { request } = createRequests(app);

const START = Date.parse("2026-11-20T12:00:00.000Z");
const STEAM_ID = "76561198000007001";
let sequence = 0;

/** A server reports the season XP earned on it; the keys of what it paid. */
async function sync(serverId: string, seasonXp: number): Promise<string[]> {
	sequence += 1;
	const now = new Date(START + sequence * 60_000);
	setSystemTime(now);
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			classXp: {},
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			sequence,
			serverId,
			stats: {},
			steamId: STEAM_ID,
			syncedAt: now.toISOString(),
			xp: syncXp(0, seasonXp),
		}),
		headers: {
			authorization: `Bearer ${TEST_SYNC_TOKEN}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
	const { levels } = (await response.json()) as { levels?: LevelNews[] };
	return (levels ?? []).map((entry) => entry.key);
}

async function season(): Promise<LevelsAnswer["season"]> {
	const response = await request(`/api/renown/levels/player/${STEAM_ID}`);
	expect(response.status).toBe(200);
	return ((await response.json()) as LevelsAnswer).season;
}

beforeEach(() => {
	database.clear();
	sequence = 0;
	setSystemTime(new Date(START));
});

afterAll(() => {
	setSystemTime();
});

describe("Season stars over two servers", () => {
	test("season XP past level 100 counts when neither server is there", async () => {
		expect(await sync("teufort-01", SEASON_CAP_XP - 50_000)).toEqual([]);
		const { seasonNumber } = await season();
		const stars = [`star:${seasonNumber}:1`, `star:${seasonNumber}:2`];
		expect(await sync("expeditions-01", 78_000)).toEqual(stars);
		expect(await season()).toMatchObject({ overtimeXp: 28_000, stars: 2 });
		// The same again pays nothing twice.
		expect(await sync("expeditions-01", 78_000)).toEqual([]);
	});

	test("one server at level 100 has no more than it reports", async () => {
		expect(await sync("teufort-01", SEASON_CAP_XP)).toEqual([]);
		expect(await season()).toMatchObject({ overtimeXp: 0, stars: 0 });
	});
});
