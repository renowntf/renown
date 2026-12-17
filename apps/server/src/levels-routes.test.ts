import {
	afterAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import {
	CASUAL_TIER_XP,
	classLevel,
	classXpForLevel,
	type LevelsAnswer,
	SEASON_CAP_XP,
	weaponLevel,
	weaponXp,
} from "@renown/game-data";

import type { LevelNews } from "./levels-store";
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

const database = createFakeMongoClient();
let authSession: TestSession | null = null;
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => authSession,
});

const { default: app } = await import("./index");
const { request } = createRequests(app);

const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;
let sequence = 0;

const ada = {
	id: "levels-merc-1",
	name: "Example Pyro",
	steamId: "76561198000007001",
};

function syncBody(
	fields: Record<string, unknown> = {}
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
		xp: syncXp(0),
		...fields,
	};
}

async function post(fields: Record<string, unknown>): Promise<Response> {
	return await request("/api/renown/server-sync", {
		body: JSON.stringify(syncBody(fields)),
		headers: {
			authorization: `Bearer ${TEST_SYNC_TOKEN}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

/** Sends a sync and answers its level milestones. */
async function sync(
	fields: Record<string, unknown> = {}
): Promise<LevelNews[]> {
	const response = await post(fields);
	const data = (await response.json()) as {
		error?: string;
		levels?: LevelNews[];
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	expect(Array.isArray(data.levels)).toBe(true);
	return data.levels ?? [];
}

async function publicLevels(
	steamId: string = ada.steamId
): Promise<LevelsAnswer> {
	const response = await request(`/api/renown/levels/player/${steamId}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("public");
	return (await response.json()) as LevelsAnswer;
}

/** Weapon mastery counts, as the weapon reports keep them. */
function seedWeapons(counts: Record<string, Record<string, number>>): void {
	database.seed("renown_weapon_mastery", [
		{
			_id: ada.steamId,
			counts,
			createdAt: new Date(START),
			paid: [],
			steamId: ada.steamId,
			updatedAt: new Date(START),
		},
	]);
}

function keysOf(news: readonly LevelNews[]): string[] {
	return news.map((entry) => entry.key);
}

function grants(): readonly Record<string, unknown>[] {
	return database.documents("renown_reward_grants");
}

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
	database.seed("account", [
		{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Levels", () => {
	test("an old plugin's sync still counts and keeps or pays no levels", async () => {
		const news = await sync({ xp: syncXp(CASUAL_TIER_XP + 1) });
		expect(news).toEqual([]);
		expect(database.documents("renown_levels")).toEqual([]);
		expect(grants()).toEqual([]);
		// Its prestige still shows, from the synced career XP.
		const levels = await publicLevels();
		expect(levels.prestige).toMatchObject({
			prestige: 1,
			tier: 2,
			title: "Prestige I",
		});
		expect(
			levels.classes.every((entry) => entry.level === 1 && entry.totalXp === 0)
		).toBe(true);
	});

	test("a new sync keeps class XP and seconds, added up across servers", async () => {
		await sync({
			classSeconds: { pyro: 600, spy: 30 },
			classXp: { pyro: 4000 },
		});
		await sync({
			classSeconds: { pyro: 300 },
			classXp: { medic: 1500, pyro: 2000 },
			serverId: "expeditions-01",
		});
		const [doc] = database.documents("renown_levels");
		expect(doc).toMatchObject({ paid: [], steamId: ada.steamId });
		const servers = doc?.servers as Record<
			string,
			{ classXp: Record<string, number> }
		>;
		expect(Object.keys(servers).sort()).toEqual([
			"expeditions-01",
			"teufort-01",
		]);
		expect(servers["expeditions-01"]?.classXp).toEqual({
			medic: 1500,
			pyro: 2000,
		});
		const levels = await publicLevels();
		const pyro = levels.classes.find((entry) => entry.classId === "pyro");
		expect(pyro).toMatchObject({ level: 7, seconds: 900, totalXp: 6000 });
		expect(
			levels.classes.find((entry) => entry.classId === "medic")
		).toMatchObject({
			level: 2,
			totalXp: 1500,
		});
		expect(
			levels.classes.find((entry) => entry.classId === "spy")?.seconds
		).toBe(30);
	});

	test("unknown classes and out of range figures are refused", async () => {
		for (const fields of [
			{ classXp: { civilian: 10 } },
			{ classXp: { pyro: -1 } },
			{ classSeconds: { pyro: 315_360_001 }, classXp: {} },
			{ classXp: {}, seasonOvertimeXp: 2_000_000_001 },
		]) {
			expect((await post(fields)).status).toBe(400);
		}
	});

	test("the answers: prestige, stars, class levels, class stats and weapon levels", async () => {
		seedWeapons({
			backburner: { crits: 40, kills: 50, worn: 300 },
			"flame-thrower": { clears: 4, giants: 10, kills: 120, worn: 500 },
		});
		await sync({
			classSeconds: { pyro: 7200 },
			classXp: { pyro: classXpForLevel(25) + 500 },
			seasonOvertimeXp: 25_000,
			xp: syncXp(CASUAL_TIER_XP * 2 + 10, SEASON_CAP_XP),
		});
		const levels = await publicLevels();
		expect(levels.steamId).toBe(ada.steamId);
		expect(levels.prestige).toMatchObject({
			prestige: 2,
			rank: 301,
			tier: 3,
			title: "Prestige II",
		});
		expect(levels.season).toMatchObject({
			overtimeXp: 25_000,
			stars: 2,
			title: "",
			xpIntoStar: 5000,
			xpPerStar: 10_000,
		});
		expect(typeof levels.season.seasonNumber).toBe("number");
		expect(levels.classes.map((entry) => entry.classId)).toEqual([
			"scout",
			"soldier",
			"pyro",
			"demoman",
			"heavy",
			"engineer",
			"medic",
			"sniper",
			"spy",
		]);
		const pyro = levels.classes.find((entry) => entry.classId === "pyro");
		expect(pyro).toMatchObject({
			...classLevel(classXpForLevel(25) + 500),
			level: 25,
			seconds: 7200,
		});
		// "With" counts add up; loadout counts (worn, clears) are the best one.
		expect(pyro?.stats).toMatchObject({
			clears: 4,
			crits: 40,
			giants: 10,
			kills: 170,
			worn: 500,
		});
		expect(pyro?.weapons.map((entry) => entry.id)).toEqual([
			"flame-thrower",
			"backburner",
		]);
		const flames = pyro?.weapons[0];
		const flameCounts = { clears: 4, giants: 10, kills: 120, worn: 500 };
		expect(flames).toMatchObject({
			...weaponLevel(weaponXp(flameCounts)),
			counts: flameCounts,
			strangeCount: 120,
		});
		expect(flames?.totalXp).toBe(120 * 10 + 10 * 40 + 500 * 2 + 4 * 100);
		expect(typeof flames?.strange).toBe("string");
		// Titles the milestones gave.
		expect(levels.titles).toEqual([
			"Prestige I",
			"Prestige II",
			"Veteran Pyro",
		]);

		// The merc's own answer is the same, privately.
		authSession = { user: { id: ada.id, name: ada.name } };
		const own = await request("/api/renown/levels");
		expect(own.status).toBe(200);
		expect(own.headers.get("cache-control")).toContain("private");
		expect(await own.json()).toEqual(levels);
	});

	test("the own route needs a session, and no linked Steam ID answers zeros", async () => {
		expect((await request("/api/renown/levels")).status).toBe(401);
		authSession = { user: { id: "levels-merc-unlinked", name: "Nobody" } };
		const response = await request("/api/renown/levels");
		expect(response.status).toBe(200);
		const levels = (await response.json()) as LevelsAnswer;
		expect(levels.steamId).toBeNull();
		expect(levels.prestige).toMatchObject({
			careerXp: 0,
			prestige: 0,
			rank: 1,
			tier: 1,
		});
		expect(levels.season).toMatchObject({
			overtimeXp: 0,
			seasonNumber: null,
			stars: 0,
		});
		expect(levels.classes).toHaveLength(9);
		expect(levels.titles).toEqual([]);
	});

	test("an invalid Steam ID is refused", async () => {
		expect((await request("/api/renown/levels/player/12345")).status).toBe(400);
		expect(
			(await request("/api/renown/levels/player/7656119800000700x")).status
		).toBe(400);
	});

	test("each milestone is paid once, with its bars and Locker item", async () => {
		seedWeapons({ "flame-thrower": { kills: 8000 } });
		const fields = {
			classXp: { pyro: classXpForLevel(25) },
			seasonOvertimeXp: 10_000,
			xp: syncXp(CASUAL_TIER_XP + 1, SEASON_CAP_XP),
		};
		const first = await sync(fields);
		const levels = await publicLevels();
		const season = levels.season.seasonNumber;
		expect(keysOf(first)).toEqual([
			"prestige:1",
			`star:${season}:1`,
			"class:pyro:10",
			"class:pyro:25",
			"weapon-top:flame-thrower",
		]);
		expect(first[0]).toEqual({
			bars: 10,
			itemName: "Prestige I",
			key: "prestige:1",
			kind: "prestige",
			name: "Prestige I",
			title: "Prestige I",
		});
		expect(first[1]).toMatchObject({ bars: 3, kind: "star" });
		expect(first[2]).toMatchObject({
			bars: 5,
			itemName: "Pyro Service Banner",
			title: "",
		});
		expect(first[3]).toMatchObject({ bars: 10, title: "Veteran Pyro" });
		expect(first[4]).toMatchObject({ bars: 3, kind: "weapon" });
		expect(first.some((news) => "shards" in news)).toBe(false);

		// The same sync again pays nothing, nor does one from another server
		// that adds too little for a next milestone.
		expect(await sync(fields)).toEqual([]);
		expect(
			await sync({
				classXp: { pyro: 10 },
				seasonOvertimeXp: 10,
				serverId: "expeditions-01",
				xp: syncXp(10, 10),
			})
		).toEqual([]);

		const rows = grants();
		const byId = new Map(rows.map((row) => [row._id, row]));
		// Three Locker items and a bar grant per milestone (#178).
		expect(rows).toHaveLength(8);
		const barsOf = (key: string) =>
			byId.get(`${ada.steamId}:levels:${key}`)?.bars;
		expect(keysOf(first).map(barsOf)).toEqual([10, 3, 5, 10, 3]);
		expect(byId.get(`${ada.steamId}:title-prestige-1`)).toMatchObject({
			bars: 0,
			itemId: "title-prestige-1",
			kind: "title",
			label: "Prestige I",
			source: "levels",
			steamId: ada.steamId,
		});
		expect(byId.get(`${ada.steamId}:banner-class-pyro`)).toMatchObject({
			itemId: "banner-class-pyro",
			kind: "banner",
		});
		expect(byId.get(`${ada.steamId}:title-veteran-pyro`)).toMatchObject({
			itemId: "title-veteran-pyro",
			kind: "title",
		});
		expect(byId.get(`${ada.steamId}:levels:star:${season}:1`)).toMatchObject({
			bars: 3,
			itemId: "australium-bars",
			kind: "bars",
			label: "3 Australium bars",
			source: "levels",
		});
		const [doc] = database.documents("renown_levels");
		expect([...((doc?.paid ?? []) as string[])].sort()).toEqual(
			keysOf(first).sort()
		);
	});

	test("at most eight milestones an answer, lower ones first, the rest next sync", async () => {
		const fields = {
			classXp: { pyro: 0 },
			seasonOvertimeXp: 110_000,
			xp: syncXp(0, SEASON_CAP_XP),
		};
		const first = await sync(fields);
		const season = (await publicLevels()).season.seasonNumber;
		expect(keysOf(first)).toEqual(
			[1, 2, 3, 4, 5, 6, 7, 8].map((star) => `star:${season}:${star}`)
		);
		expect(first[4]).toMatchObject({ itemName: "Overtime", title: "Overtime" });
		const second = await sync(fields);
		expect(keysOf(second)).toEqual(
			[9, 10, 11].map((star) => `star:${season}:${star}`)
		);
		expect(second[1]).toMatchObject({ title: "Double Shift" });
		expect(await sync(fields)).toEqual([]);
	});

	test("stars count from season level 100 only, and per season", async () => {
		// Below season level 100, overtime counts for nothing.
		expect(
			await sync({ classXp: {}, seasonOvertimeXp: 30_000, xp: syncXp(0, 1000) })
		).toEqual([]);
		const season = (await publicLevels()).season.seasonNumber ?? 0;
		expect(
			keysOf(
				await sync({
					classXp: {},
					seasonOvertimeXp: 20_000,
					xp: syncXp(0, SEASON_CAP_XP),
				})
			)
		).toEqual([`star:${season}:1`, `star:${season}:2`]);
		// A server counting another season: its stars are that season's.
		const other = season + 1;
		expect(
			keysOf(
				await sync({
					classXp: {},
					seasonNumber: other,
					seasonOvertimeXp: 10_000,
					serverId: "expeditions-01",
					xp: syncXp(0, SEASON_CAP_XP),
				})
			)
		).toEqual([`star:${other}:1`]);
		// The answer shows the season in force only.
		expect((await publicLevels()).season).toMatchObject({
			overtimeXp: 20_000,
			stars: 2,
		});
	});

	test("Prestige VII and the class top pay their titles", async () => {
		const news = await sync({
			classXp: { heavy: classXpForLevel(50) },
			xp: syncXp(CASUAL_TIER_XP * 7 + 1),
		});
		expect(keysOf(news)).toEqual([
			"prestige:1",
			"prestige:2",
			"prestige:3",
			"prestige:4",
			"prestige:5",
			"prestige:6",
			"prestige:7",
			"class:heavy:10",
		]);
		expect(
			keysOf(
				await sync({
					classXp: { heavy: classXpForLevel(50) },
					xp: syncXp(CASUAL_TIER_XP * 7 + 1),
				})
			)
		).toEqual(["class:heavy:25", "class:heavy:50"]);
		const levels = await publicLevels();
		expect(levels.prestige).toMatchObject({ prestige: 7, tier: 8 });
		expect(levels.titles).toContain("Heavy Lifer");
		expect(levels.titles).toContain("Prestige VII");
		expect(
			levels.classes.find((entry) => entry.classId === "heavy")
		).toMatchObject({
			level: 50,
			maxed: true,
			xpToNext: 0,
		});
	});
});
