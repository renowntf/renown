import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import {
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_NEWS_MAX,
	type AchievementProgress,
	type AchievementStrike,
	getCasualProgression,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, servers, stats and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";

process.env.NODE_ENV = "production";

/** When set, every read or write of the coins fails. */
let coinsDown = false;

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

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) =>
			name === "renown_achievement_coins" ? coins() : database.collection(name),
	},
}));
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: "http://localhost:3000",
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
};
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: { getSession: async () => authSession },
		handler: async () => new Response("Not implemented", { status: 501 }),
	},
}));
mock.module("evlog", () => ({ initLogger: () => undefined }));
mock.module("evlog/better-auth", () => ({
	createAuthMiddleware:
		() => async (_log: unknown, _headers: Headers, _path: string) =>
			undefined,
}));
mock.module("evlog/hono", () => ({
	evlog:
		() => async (context: MiddlewareContext, next: () => Promise<void>) => {
			context.set("log", {});
			await next();
		},
}));
mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));

const { default: app } = await import("./index");

const START = Date.parse("2026-11-20T12:00:00.000Z");
/** The API's clock, moved a minute on for every sync. */
let clock = START;
let sequence = 0;

const ada = {
	id: "coin-merc-1",
	name: "Example Striker",
	steamId: "76561198000005001",
};
const ben = {
	id: "coin-merc-2",
	name: "Example Bystander",
	steamId: "76561198000005002",
};
/** Signed in, but no Steam account linked. */
const cy = { id: "coin-merc-3", name: "Example Newcomer" };

/** The XP block of a sync, as the plugin builds it from the XP curve. */
function xpFor(careerXp: number): RenownSyncPayload["xp"] {
	const career = getCasualProgression(careerXp);
	const season = getCasualProgression(0);
	return {
		career: careerXp,
		careerGrade: career.grade,
		careerLevel: career.level,
		careerRank: career.rank,
		careerTier: career.tier,
		careerXpForLevel: career.xpForLevel,
		careerXpToNext: career.xpToNext,
		season: 0,
		seasonGrade: season.grade,
		seasonLevel: Math.min(100, season.level),
		seasonPassLevel: Math.min(100, season.level),
		seasonTier: season.tier,
		seasonXpForLevel: season.xpForLevel,
		seasonXpToNext: season.xpToNext,
		spellShards: 0,
		teamSupport: 0,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 0,
		weeklyBoostUnlocked: false,
		weeklyDailyStreak: 0,
		weeklyDailyStreakGoal: 3,
	};
}

const baseXp = xpFor(0);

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

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface SyncAnswer {
	accepted?: boolean;
	achievements?: AchievementStrike[];
	contracts?: number;
	error?: string;
}

/** Sends a sync that must be accepted, and answers its new coins. */
async function sync(
	fields: Partial<RenownSyncPayload> = {}
): Promise<AchievementStrike[]> {
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify(syncBody(fields)),
		headers: {
			authorization: `Bearer ${syncToken}`,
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

async function getJson<T>(
	path: string
): Promise<{ data: T; response: Response }> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return { data: (await response.json()) as T, response };
}

async function progressOf(steamId: string): Promise<AchievementProgress> {
	return (
		await getJson<AchievementProgress>(
			`/api/renown/achievements/player/${steamId}`
		)
	).data;
}

function entry(progress: AchievementProgress, id: string) {
	const found = progress.achievements.find((item) => item.id === id);
	if (!found) {
		throw new Error(`No achievement ${id}`);
	}
	return found;
}

function coinRow(steamId: string, achievementId: string, tier: number) {
	return database
		.documents("renown_achievement_coins")
		.find((doc) => doc._id === `${steamId}:${achievementId}:${tier}`);
}

function names(strikes: AchievementStrike[]): string[] {
	return strikes.map((strike) => `${strike.id}:${strike.tier}`);
}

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

describe("Striking coins on a sync", () => {
	test("a sync below every goal strikes nothing", async () => {
		expect(
			await sync({ stats: { robotsKilled: 99, tanksDestroyed: 4 } })
		).toEqual([]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(0);
	});

	test("reaching a goal strikes the coin and names its metal and XP", async () => {
		const strikes = await sync({ stats: { robotsKilled: 100 } });
		expect(strikes).toEqual([
			{
				id: "scrap-merchant",
				label: "Gravel",
				name: "Scrap Merchant",
				tier: 0,
				tierId: "gravel",
				title: "",
				xp: 100,
			},
		]);
		const row = coinRow(ada.steamId, "scrap-merchant", 0);
		expect(row).toMatchObject({
			achievementId: "scrap-merchant",
			announcedBy: "teufort-01",
			steamId: ada.steamId,
			tier: 0,
			value: 100,
			xp: 100,
		});
		expect(row?.struckAt).toEqual(new Date(clock));
		expect(row?.announcedAt).toEqual(new Date(clock));
	});

	test("a coin is announced once, however often the merc syncs", async () => {
		expect(names(await sync({ stats: { robotsKilled: 100 } }))).toEqual([
			"scrap-merchant:0",
		]);
		expect(await sync({ stats: { robotsKilled: 150 } })).toEqual([]);
		expect(await sync({ stats: { robotsKilled: 999 } })).toEqual([]);
		expect(names(await sync({ stats: { robotsKilled: 1000 } }))).toEqual([
			"scrap-merchant:1",
		]);
		expect(await sync({ stats: { robotsKilled: 1001 } })).toEqual([]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(2);
	});

	test("a jump over several goals strikes every coin on the way", async () => {
		const strikes = await sync({ stats: { tanksDestroyed: 1000 } });
		expect(names(strikes)).toEqual([
			"tank-buster:0",
			"tank-buster:1",
			"tank-buster:2",
			"tank-buster:3",
		]);
		expect(strikes.map((strike) => strike.xp)).toEqual([100, 250, 500, 1000]);
		expect(strikes.map((strike) => strike.title)).toEqual([
			"",
			"",
			"",
			"Tank Buster",
		]);
	});

	test("one answer carries at most eight coins and the rest follow", async () => {
		// A veteran's first sync: 5 achievements at Australium, 20 coins.
		const veteran = {
			giantsKilled: 2000,
			headshots: 5000,
			revives: 1000,
			robotsKilled: 25_000,
			tanksDestroyed: 1000,
		};
		const first = await sync({ stats: veteran });
		expect(first).toHaveLength(ACHIEVEMENT_NEWS_MAX);
		// Lower metals come first.
		expect(first.map((strike) => strike.tier)).toEqual([
			0, 0, 0, 0, 0, 1, 1, 1,
		]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(20);
		const second = await sync({ stats: veteran });
		const third = await sync({ stats: veteran });
		const fourth = await sync({ stats: veteran });
		expect(second).toHaveLength(8);
		expect(third).toHaveLength(4);
		expect(fourth).toEqual([]);
		const told = names([...first, ...second, ...third]);
		expect(new Set(told).size).toBe(20);
		const paid = [...first, ...second, ...third].reduce(
			(sum, strike) => sum + strike.xp,
			0
		);
		expect(paid).toBe(5 * (100 + 250 + 500 + 1000));
		const progress = await progressOf(ada.steamId);
		expect(progress.xpEarned).toBe(paid);
		expect(progress.xpPending).toBe(0);
	});

	test("two game servers never pay the same coin", async () => {
		expect(
			names(await sync({ serverId: "teufort-01", stats: { revives: 5 } }))
		).toEqual(["second-wind:0"]);
		// The other server holds lower numbers for the same merc.
		expect(
			await sync({ serverId: "expeditions-01", stats: { revives: 5 } })
		).toEqual([]);
		expect(coinRow(ada.steamId, "second-wind", 0)?.announcedBy).toBe(
			"teufort-01"
		);
	});

	test("numbers from several game servers are not added up", async () => {
		await sync({ serverId: "teufort-01", stats: { robotsKilled: 60 } });
		// 60 on one server and 70 on the other is not the 100 of the goal.
		expect(
			await sync({ serverId: "expeditions-01", stats: { robotsKilled: 70 } })
		).toEqual([]);
		expect(entry(await progressOf(ada.steamId), "scrap-merchant").value).toBe(
			70
		);
	});

	test("each merc strikes their own coins", async () => {
		await sync({ stats: { backstabs: 25 } });
		expect(
			names(await sync({ stats: { backstabs: 25 }, steamId: ben.steamId }))
		).toEqual(["backstab-bulletin:0"]);
		expect(coinRow(ada.steamId, "backstab-bulletin", 0)).toBeDefined();
		expect(coinRow(ben.steamId, "backstab-bulletin", 0)).toBeDefined();
	});

	test("hours played, career level and spell tokens count", async () => {
		const strikes = await sync({
			inventory: {
				equippedSpell: null,
				spellTokens: { bats: 2, fireball: 1, teleport: 1 },
				tokens: {},
			},
			stats: { timePlayedSeconds: 3600 },
			// Career level 32 on the XP curve.
			xp: xpFor(26_250),
		});
		expect(names(strikes)).toEqual([
			"shift-worker:0",
			"career-merc:0",
			"spellbound:0",
			"career-merc:1",
			"spellbound:1",
		]);
	});

	test("a cleared stock mission counts for the tour, the stamps and the robots", async () => {
		const run = (missionId: string, runId: string) => ({
			completed: true,
			ducksEarned: 0,
			durationSeconds: 1800,
			missionId,
			runId,
			stars: 0,
			wave: 8,
			waveStars: [],
		});
		const first = await sync({
			run: run("mvm_decoy", "example-run-1"),
			stats: { missionsCompleted: 1 },
		});
		// Mission Accomplished (a stat), the first stamp, and the robots Doe's
		// Drill sends, which the Collector's Book logs on a clear.
		expect(names(first)).toContain("mission-accomplished:0");
		expect(names(first)).toContain("stamp-collector:0");
		const afterOne = await progressOf(ada.steamId);
		expect(entry(afterOne, "tour-of-duty").value).toBe(1);
		expect(entry(afterOne, "stamp-collector").value).toBe(1);
		expect(entry(afterOne, "robot-spotter").value).toBeGreaterThan(0);

		// The same mission again changes nothing; two more missions reach 3.
		await sync({ run: run("mvm_decoy", "example-run-2") });
		expect(entry(await progressOf(ada.steamId), "tour-of-duty").value).toBe(1);
		await sync({
			map: "mvm_coaltown",
			run: run("mvm_coaltown", "example-run-3"),
		});
		const third = await sync({
			map: "mvm_mannworks",
			run: run("mvm_mannworks", "example-run-4"),
		});
		expect(names(third)).toContain("tour-of-duty:0");
		expect(names(third)).toContain("stamp-collector:1");
		const afterThree = await progressOf(ada.steamId);
		expect(entry(afterThree, "tour-of-duty").value).toBe(3);
		expect(entry(afterThree, "stamp-collector").value).toBe(3);
	});

	test("a run that was not cleared does not count as a clear", async () => {
		await sync({
			run: {
				completed: false,
				ducksEarned: 0,
				durationSeconds: 600,
				missionId: "mvm_decoy",
				runId: "example-run-1",
				stars: 0,
				wave: 4,
				waveStars: [],
			},
		});
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "tour-of-duty").value).toBe(0);
		expect(entry(progress, "stamp-collector").value).toBe(0);
	});

	test("completed mission and season contracts count", async () => {
		const strikes = await sync({
			contracts: [
				{ completed: true, id: "mission-mvm-decoy-complete", progress: 1 },
				{ completed: true, id: "season-kill-feed", progress: 250 },
			],
		});
		expect(names(strikes)).toContain("stamp-collector:0");
		expect(names(strikes)).toContain("decorated:0");
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "tour-of-duty").value).toBe(1);
		expect(entry(progress, "decorated").value).toBe(1);
	});

	test("a robot the game server logged counts for the Robot Spotter", async () => {
		const logged = (robotId: string, giant: boolean) => ({
			_id: `${ada.steamId}:${robotId}`,
			giant,
			robotId,
			steamId: ada.steamId,
		});
		database.seed("renown_robot_log", [
			logged("heavyweight-champ", false),
			// A giant with no name of its own is "giant-heavy" in the Book.
			logged("heavy", true),
			// Not in the roster: a Workshop robot.
			logged("example-workshop-robot", false),
			{ ...logged("sir-nukesalot", true), steamId: ben.steamId },
		]);
		await sync();
		expect(entry(await progressOf(ada.steamId), "robot-spotter").value).toBe(2);
	});

	test("a coin struck stays struck when its number drops", async () => {
		await sync({
			inventory: {
				equippedSpell: null,
				spellTokens: { bats: 1 },
				tokens: {},
			},
		});
		// The spell was cast: the merc holds no token any more.
		expect(
			await sync({
				inventory: { equippedSpell: null, spellTokens: {}, tokens: {} },
			})
		).toEqual([]);
		const spells = entry(await progressOf(ada.steamId), "spellbound");
		expect(spells.value).toBe(0);
		expect(spells.tier).toBe(0);
		expect(spells.struckAt[0]).not.toBeNull();
	});

	test("a failing coin store never costs the merc the sync", async () => {
		coinsDown = true;
		expect(await sync({ stats: { robotsKilled: 100 } })).toEqual([]);
		expect(database.documents("renown_server_progress")).toHaveLength(1);
		// The coin is struck and paid at the next sync that works.
		coinsDown = false;
		expect(names(await sync({ stats: { robotsKilled: 100 } }))).toEqual([
			"scrap-merchant:0",
		]);
	});

	test("a coin the catalog no longer has is never announced", async () => {
		database.seed("renown_achievement_coins", [
			{
				_id: `${ada.steamId}:retired-feat:0`,
				achievementId: "retired-feat",
				announcedAt: null,
				announcedBy: null,
				steamId: ada.steamId,
				struckAt: new Date(START),
				tier: 0,
				value: 1,
				xp: 0,
			},
		]);
		expect(await sync()).toEqual([]);
		expect(coinRow(ada.steamId, "retired-feat", 0)?.announcedAt).toBeNull();
	});
});

describe("Reading achievements", () => {
	test("a merc with nothing counted has every achievement and no coin", async () => {
		const { data, response } = await getJson<AchievementProgress>(
			`/api/renown/achievements/player/${ben.steamId}`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.steamId).toBe(ben.steamId);
		expect(data.coins).toBe(0);
		expect(data.coinsTotal).toBe(ACHIEVEMENT_COIN_COUNT);
		expect(data.achievements).toHaveLength(ACHIEVEMENT_COIN_COUNT / 4);
		expect(data.titles).toEqual([]);
	});

	test("the public answer shows value, tier, next goal and coin dates", async () => {
		await sync({ stats: { robotsKilled: 1200, tanksDestroyed: 1000 } });
		const struck = new Date(clock).toISOString();
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "scrap-merchant")).toEqual({
			id: "scrap-merchant",
			next: 5000,
			struckAt: [struck, struck, null, null],
			tier: 1,
			value: 1200,
		});
		expect(entry(progress, "tank-buster")).toEqual({
			id: "tank-buster",
			next: null,
			struckAt: [struck, struck, struck, struck],
			tier: 3,
			value: 1000,
		});
		expect(progress.coins).toBe(6);
		expect(progress.coinsByTier).toEqual([2, 2, 1, 1]);
		expect(progress.titles).toEqual(["Tank Buster"]);
		expect(progress.xpEarned).toBe(100 + 250 + 100 + 250 + 500 + 1000);
		expect(progress.xpPending).toBe(0);
	});

	test("reading never strikes a coin: a goal reached waits for the next sync", async () => {
		database.seed("renown_server_progress", [
			{
				serverId: "teufort-01",
				stats: { robotsKilled: 100 },
				steamId: ada.steamId,
				syncedAt: new Date(START),
				xp: { career: 0 },
			},
		]);
		const progress = await progressOf(ada.steamId);
		const robots = entry(progress, "scrap-merchant");
		expect(robots.tier).toBe(0);
		expect(robots.struckAt).toEqual([null, null, null, null]);
		expect(progress.xpEarned).toBe(0);
		expect(progress.xpPending).toBe(100);
		expect(database.documents("renown_achievement_coins")).toHaveLength(0);
	});

	test("the signed-in merc reads their own coins, privately", async () => {
		await sync({ stats: { robotsKilled: 100 } });
		expect((await request("/api/renown/achievements")).status).toBe(401);
		authSession = { user: { id: ada.id, name: ada.name } };
		const own = await getJson<AchievementProgress>("/api/renown/achievements");
		expect(own.response.headers.get("cache-control")).toContain("private");
		expect(own.data.steamId).toBe(ada.steamId);
		expect(own.data.coins).toBe(1);
		authSession = { user: { id: ben.id, name: ben.name } };
		const other = await getJson<AchievementProgress>(
			"/api/renown/achievements"
		);
		expect(other.data.steamId).toBe(ben.steamId);
		expect(other.data.coins).toBe(0);
	});

	test("an account with no linked Steam ID has no coins", async () => {
		authSession = { user: { id: cy.id, name: cy.name } };
		const { data } = await getJson<AchievementProgress>(
			"/api/renown/achievements"
		);
		expect(data.steamId).toBeNull();
		expect(data.coins).toBe(0);
		expect(data.achievements).toHaveLength(ACHIEVEMENT_COIN_COUNT / 4);
	});

	test("a Steam ID of the wrong shape is refused", async () => {
		for (const steamId of ["123", "STEAM_0:1:12345", "7656119800000500x"]) {
			const response = await request(
				`/api/renown/achievements/player/${steamId}`
			);
			expect(response.status).toBe(400);
		}
	});

	test("a failing database answers 503, not an empty book", async () => {
		coinsDown = true;
		const response = await request(
			`/api/renown/achievements/player/${ada.steamId}`
		);
		expect(response.status).toBe(503);
	});
});
