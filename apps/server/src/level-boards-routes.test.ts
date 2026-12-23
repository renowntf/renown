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
	classLevel,
	classXpForLevel,
	DEFAULT_LEADERBOARDS,
	LEVEL_CLASSES,
	type LevelBoardEntry,
	strangeRankName,
	type WeaponCounts,
	weaponLevel,
	weaponMasteryDefinition,
	weaponXp,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, names and counts below are made up.

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

const database = createFakeMongoClient();
let mongoDown = false;
const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) => {
			if (mongoDown) {
				throw new Error("Mongo is down");
			}
			return database.collection(name);
		},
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
	STEAM_API_KEY: steamKey as string | undefined,
};
mock.module("@renown/env/server", () => ({ env: testEnv }));
mock.module("@renown/auth", () => ({
	auth: {
		api: { getSession: async () => null },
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
const { forgetSteamFriends } = await import("./steam-friends");

const START = Date.parse("2026-11-20T12:00:00.000Z");

const ada = "76561198000008001";
const bea = "76561198000008002";
const cid = "76561198000008003";
const dot = "76561198000008004";

/** Steam knows the names of every merc but Bea. */
function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	const ids = (url.searchParams.get("steamids") ?? "").split(",");
	return Promise.resolve(
		Response.json({
			response: {
				players: ids
					.filter((steamid) => steamid !== bea)
					.map((steamid) => ({
						personaname: `Steam Name ${steamid.slice(-2)}`,
						personastate: 0,
						steamid,
					})),
			},
		})
	);
}

function levelsDoc(
	steamId: string,
	servers: Record<
		string,
		{ classSeconds?: Record<string, number>; classXp: Record<string, number> }
	>
): Record<string, unknown> {
	const rows: Record<string, unknown> = {};
	for (const [serverId, row] of Object.entries(servers)) {
		rows[serverId] = {
			at: new Date(START),
			careerXp: 0,
			classSeconds: row.classSeconds ?? {},
			classXp: row.classXp,
			seasonNumber: 0,
			seasonOvertimeXp: 0,
		};
	}
	return {
		_id: steamId,
		createdAt: new Date(START),
		paid: [],
		servers: rows,
		steamId,
		updatedAt: new Date(START),
	};
}

function weaponDoc(
	steamId: string,
	counts: Record<string, Record<string, unknown>>
) {
	return {
		_id: steamId,
		counts,
		createdAt: new Date(START),
		paid: [],
		steamId,
		updatedAt: new Date(START),
	};
}

function masteryRank(steamId: string, classId: string, rank: number) {
	return {
		_id: `${steamId}:${classId}:${rank}`,
		announcedAt: null,
		announcedBy: null,
		classId,
		rank,
		steamId,
		struckAt: new Date(START),
		xp: 0,
	};
}

const adaPyro = classXpForLevel(20) + 100;
/** What Ada played on a second server: it adds to the first. */
const adaPyroElsewhere = 500;
const beaPyro = classXpForLevel(20) + 900;
const cidPyro = classXpForLevel(30);

const adaFlames: WeaponCounts = { crits: 10, kills: 120, worn: 300 };
const adaBackburner: WeaponCounts = { kills: 40 };
const beaFlames: WeaponCounts = { giants: 20, kills: 500, worn: 900 };
const dotMedigun: WeaponCounts = { healing: 90_000, worn: 400 };

function seed(): void {
	database.seed("renown_levels", [
		levelsDoc(ada, {
			"expeditions-01": { classXp: { pyro: adaPyroElsewhere } },
			"teufort-01": {
				classSeconds: { pyro: 3600 },
				classXp: { pyro: adaPyro, scout: 2000 },
			},
		}),
		levelsDoc(bea, {
			"teufort-01": { classSeconds: { pyro: 100 }, classXp: { pyro: beaPyro } },
		}),
		levelsDoc(cid, {
			"teufort-01": { classXp: { medic: classXpForLevel(5), pyro: cidPyro } },
		}),
		levelsDoc(dot, {
			"teufort-01": { classXp: { heavy: classXpForLevel(40) } },
		}),
		// No Steam ID: never on a board.
		{ _id: "not-a-steam-id", servers: { a: { classXp: { pyro: 99_999 } } } },
	]);
	database.seed("renown_weapon_mastery", [
		weaponDoc(ada, { backburner: adaBackburner, "flame-thrower": adaFlames }),
		// Junk counts are dropped by the counts reader.
		weaponDoc(bea, {
			"flame-thrower": { ...beaFlames, crits: -4, oops: 9 },
			"not-a-weapon": { kills: 9 },
		}),
		weaponDoc(dot, { "medi-gun": dotMedigun }),
	]);
	database.seed("renown_class_mastery", [
		masteryRank(ada, "pyro", 1),
		masteryRank(ada, "pyro", 3),
		masteryRank(ada, "pyro", 2),
		masteryRank(ada, "scout", 5),
		masteryRank(cid, "pyro", 1),
	]);
}

async function request(path: string): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`));
}

async function board(query: string): Promise<{
	class?: string;
	// Every board row names its merc's country (country-store withCountries).
	entries: (LevelBoardEntry & { country: string | null })[];
	scope: string;
	weapon?: string;
}> {
	const response = await request(`/api/renown/leaderboards?${query}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("public");
	return (await response.json()) as Awaited<ReturnType<typeof board>>;
}

beforeEach(() => {
	database.clear();
	mongoDown = false;
	forgetSteamFriends();
	globalThis.fetch = fakeSteam as typeof fetch;
	setSystemTime(new Date(START));
});

afterAll(() => {
	globalThis.fetch = realFetch;
	mongoDown = false;
	setSystemTime();
});

describe("Level leaderboards", () => {
	test("a class board ranks by class level, then class XP, with mastery rank and play time", async () => {
		seed();
		const answer = await board("scope=class&class=pyro");
		expect(answer.scope).toBe("class");
		expect(answer.class).toBe("pyro");
		// No merc here has a country (country-boards.ts): every board says so.
		expect(answer.entries).toEqual([
			{
				country: null,
				displayName: "Steam Name 03",
				masteryRank: 1,
				rank: 1,
				seconds: 0,
				steamId: cid,
				unit: "level",
				value: 30,
				xp: cidPyro,
			},
			{
				// Steam says nothing of Bea: the fallback name.
				country: null,
				displayName: "Steam 008002",
				masteryRank: 0,
				rank: 2,
				seconds: 100,
				steamId: bea,
				unit: "level",
				value: 20,
				xp: beaPyro,
			},
			{
				country: null,
				displayName: "Steam Name 01",
				masteryRank: 3,
				rank: 3,
				seconds: 3600,
				steamId: ada,
				unit: "level",
				value: 20,
				xp: adaPyro + adaPyroElsewhere,
			},
		]);
	});

	test("the All classes board adds up class levels", async () => {
		seed();
		const answer = await board("scope=classes");
		// Every class counts, an unplayed one at level 1 (the shared rule).
		const sumOf = (xp: Record<string, number>) =>
			LEVEL_CLASSES.reduce(
				(sum, { id }) => sum + classLevel(xp[id] ?? 0).level,
				0
			);
		const expected = [
			{
				steamId: ada,
				value: sumOf({ pyro: adaPyro + adaPyroElsewhere, scout: 2000 }),
				xp: adaPyro + adaPyroElsewhere + 2000,
			},
			{ steamId: bea, value: sumOf({ pyro: beaPyro }), xp: beaPyro },
			{
				steamId: cid,
				value: sumOf({ medic: classXpForLevel(5), pyro: cidPyro }),
				xp: cidPyro + classXpForLevel(5),
			},
			{
				steamId: dot,
				value: sumOf({ heavy: classXpForLevel(40) }),
				xp: classXpForLevel(40),
			},
		].sort((a, b) => b.value - a.value || b.xp - a.xp);
		expect(expected[0]).toMatchObject({ steamId: dot, value: 40 + 8 });
		expect(
			answer.entries.map(({ steamId, unit, value, xp }) => ({
				steamId,
				unit,
				value,
				xp,
			}))
		).toEqual(expected.map((entry) => ({ ...entry, unit: "levels" })));
		expect(answer.entries.map((entry) => entry.rank)).toEqual([1, 2, 3, 4]);
		expect(
			answer.entries.find((entry) => entry.steamId === dot)?.displayName
		).toBe("Steam Name 04");
		// Only class boards carry the mastery rank.
		expect(answer.entries[0]?.masteryRank).toBeUndefined();
	});

	test("a weapon board ranks by weapon level, with the Strange rank and the main count", async () => {
		seed();
		const answer = await board("scope=weapon&weapon=flame-thrower");
		expect(answer).toMatchObject({ scope: "weapon", weapon: "flame-thrower" });
		const counter =
			weaponMasteryDefinition("flame-thrower")?.strangeCounter ?? "kills";
		const entryOf = (
			steamId: string,
			counts: WeaponCounts,
			rank: number,
			displayName: string
		) => ({
			country: null,
			displayName,
			mainCount: counts.kills,
			mainCounter: "kills" as const,
			rank,
			steamId,
			strange: strangeRankName(counts[counter] ?? 0),
			unit: "level",
			value: weaponLevel(weaponXp(counts)).level,
			xp: weaponXp(counts),
		});
		expect(answer.entries).toEqual([
			entryOf(bea, beaFlames, 1, "Steam 008002"),
			entryOf(ada, adaFlames, 2, "Steam Name 01"),
		]);

		// A Medi Gun's main count is its healing.
		const medigun = await board("scope=weapon&weapon=medi-gun");
		expect(medigun.entries).toHaveLength(1);
		expect(medigun.entries[0]).toMatchObject({
			mainCount: 90_000,
			mainCounter: "healing",
			steamId: dot,
			value: weaponLevel(weaponXp(dotMedigun)).level,
			xp: weaponXp(dotMedigun),
		});
	});

	test("the Quartermaster board adds up the levels of a class's weapons", async () => {
		seed();
		const answer = await board("scope=quartermaster&class=pyro");
		const levelOf = (counts: WeaponCounts) =>
			weaponLevel(weaponXp(counts)).level;
		const adaValue = levelOf(adaFlames) + levelOf(adaBackburner);
		const rows = [
			{
				steamId: ada,
				value: adaValue,
				xp: weaponXp(adaFlames) + weaponXp(adaBackburner),
			},
			{ steamId: bea, value: levelOf(beaFlames), xp: weaponXp(beaFlames) },
		].sort((a, b) => b.value - a.value || b.xp - a.xp);
		expect(answer).toMatchObject({ class: "pyro", scope: "quartermaster" });
		expect(
			answer.entries.map(({ steamId, unit, value, xp }) => ({
				steamId,
				unit,
				value,
				xp,
			}))
		).toEqual(rows.map((row) => ({ ...row, unit: "levels" })));
		// The medic's Medi Gun is not a Pyro weapon.
		expect(answer.entries.some((entry) => entry.steamId === dot)).toBe(false);
	});

	test("an unknown or missing class or weapon is refused", async () => {
		for (const query of [
			"scope=class",
			"scope=class&class=civilian",
			"scope=class&class=Pyro",
			"scope=quartermaster",
			"scope=quartermaster&class=grand",
			"scope=weapon",
			"scope=weapon&weapon=not-a-weapon",
			"scope=weapon&weapon=flame_thrower",
			"scope=levels",
		]) {
			const response = await request(`/api/renown/leaderboards?${query}`);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({
				error: "Invalid leaderboard query",
			});
		}
	});

	test("empty boards, and Mongo down answers an empty board", async () => {
		expect((await board("scope=classes")).entries).toEqual([]);
		seed();
		mongoDown = true;
		expect(await board("scope=class&class=pyro")).toEqual({
			class: "pyro",
			entries: [],
			scope: "class",
		});
		expect((await board("scope=weapon&weapon=flame-thrower")).entries).toEqual(
			[]
		);
	});

	test("the other scopes answer as before and ignore class and weapon", async () => {
		database.seed("renown_leaderboard_entries", [
			{
				displayName: "Steam 008001",
				scope: "career",
				steamId: ada,
				unit: "XP",
				updatedAt: new Date(START),
				value: 9000,
			},
			{
				displayName: "Steam 008002",
				scope: "career",
				steamId: bea,
				unit: "XP",
				updatedAt: new Date(START),
				value: 12_000,
			},
		]);
		const plain = await request("/api/renown/leaderboards?scope=career");
		expect(plain.status).toBe(200);
		expect(plain.headers.get("cache-control")).toContain("public");
		const body = (await plain.json()) as {
			entries: { displayName: string; rank: number; steamId: string }[];
			scope: string;
		};
		expect(body.scope).toBe("career");
		expect(
			body.entries.map(({ rank, steamId }) => ({ rank, steamId }))
		).toEqual([
			{ rank: 1, steamId: bea },
			{ rank: 2, steamId: ada },
		]);
		expect(body.entries[0]).toMatchObject({
			displayName: "Steam 008002",
			unit: "XP",
			value: 12_000,
		});
		const withExtras = await request(
			"/api/renown/leaderboards?scope=career&class=Bad!&weapon=x"
		);
		expect(withExtras.status).toBe(200);
		expect(await withExtras.json()).toEqual(body);

		// No scope is the season board, and an empty one answers its defaults.
		const season = await request("/api/renown/leaderboards");
		expect(season.status).toBe(200);
		expect(await season.json()).toEqual({
			entries: DEFAULT_LEADERBOARDS.season,
			scope: "season",
		});
		expect(
			(await request("/api/renown/leaderboards?scope=everything")).status
		).toBe(400);
	});
});
