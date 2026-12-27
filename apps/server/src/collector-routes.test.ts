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
	COLLECTOR_MILESTONES,
	COLLECTOR_POINTS,
	type CollectorStanding,
	type CollectorStrike,
	MVM_MISSIONS,
	MVM_ROBOTS,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { syncXp } from "./test-helpers/sync-payload";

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

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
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
let clock = START;
let sequence = 0;

const ada = {
	id: "collector-merc-1",
	name: "Example Collector",
	steamId: "76561198000007001",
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

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface SyncAnswer {
	collector?: CollectorStrike[];
	error?: string;
}

async function sync(fields: Partial<RenownSyncPayload> = {}) {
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
	return data.collector ?? [];
}

async function standing(steamId: string): Promise<CollectorStanding> {
	const response = await request(`/api/renown/collector/player/${steamId}`);
	expect(response.status).toBe(200);
	return (await response.json()) as CollectorStanding;
}

/** Example data: a merc who cleared these stock missions. */
function clearRuns(missionIds: string[]) {
	database.seed(
		"renown_run_sessions",
		missionIds.map((missionId, index) => ({
			_id: `run-${index}`,
			completed: true,
			missionId,
			steamId: ada.steamId,
		}))
	);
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

describe("Collector level", () => {
	test("a merc who only played once holds the first season grade", async () => {
		expect(await sync()).toEqual([]);
		const merc = await standing(ada.steamId);
		// Season level 1 pins the first grade's badge shell, as on the site.
		expect(merc.breakdown.grades).toBe(25);
		expect(merc.points).toBe(25);
		expect(merc.level).toBe(3);
		// Nobody synced: nothing at all.
		expect((await standing("76561198000007999")).level).toBe(1);
		expect(merc.titles).toEqual([]);
		expect(merc.collectorsRed).toBe(false);
	});

	test("cleared missions stamp the Book, and milestones are announced once", async () => {
		const decoy = MVM_MISSIONS.filter((m) => m.mapId === "mvm_decoy").map(
			(m) => m.popfile
		);
		clearRuns(decoy);
		const news = await sync();
		const merc = await standing(ada.steamId);
		expect(merc.breakdown.stamps).toBe(25);
		// A clear collects no robots: a merc has to meet them on a wave.
		expect(merc.breakdown.robots).toBe(0);
		expect(merc.level).toBeGreaterThan(1);
		const expected = COLLECTOR_MILESTONES.filter(
			(m) => m.level <= merc.level
		).map((m) => m.title);
		expect(news.map((n) => n.title)).toEqual(expected);
		expect(merc.titles).toEqual(expected);
		// Announced once, also to another server.
		expect(await sync()).toEqual([]);
		expect(await sync({ serverId: "expeditions-01" })).toEqual([]);
	});

	test("a robot in the log counts once met, destroyed or not", async () => {
		const at = new Date(START);
		const row = (robotId: string, seen: number, destroyed: number) => ({
			_id: `${ada.steamId}:${robotId}`,
			destroyed,
			firstSeenAt: at,
			giant: false,
			robotId,
			seen,
			steamId: ada.steamId,
		});
		const [met, destroyed, never] = MVM_ROBOTS.filter(
			(robot) => !robot.id.startsWith("giant-")
		);
		if (!(met && destroyed && never)) throw new Error("no example robots");
		database.seed("renown_robot_log", [
			row(met.id, 2, 0),
			// Destroyed and never reported seen: what it unlocked stays.
			row(destroyed.id, 0, 1),
			row(never.id, 0, 0),
			// A robot the Book does not know unlocks nothing.
			row("not-a-book-robot", 5, 5),
		]);
		await sync();
		const merc = await standing(ada.steamId);
		expect(merc.breakdown.robots).toBe(
			COLLECTOR_POINTS.robot[met.kind] + COLLECTOR_POINTS.robot[destroyed.kind]
		);
	});

	test("Halloween bosses in the log count: met, and more once defeated", async () => {
		const at = new Date(START);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:halloween-merasmus`,
				class: "halloween",
				destroyed: 2,
				firstSeenAt: at,
				robotId: "halloween-merasmus",
				seen: 3,
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:halloween-monoculus`,
				class: "halloween",
				destroyed: 0,
				firstSeenAt: at,
				robotId: "halloween-monoculus",
				seen: 1,
				steamId: ada.steamId,
			},
		]);
		await sync();
		const merc = await standing(ada.steamId);
		// Merasmus met and defeated (15 + 25), MONOCULUS! only met (15).
		expect(merc.breakdown.bosses).toBe(55);
		// A boss is not a robot of the roster.
		expect(merc.breakdown.robots).toBe(0);
		expect(merc.points).toBe(merc.breakdown.bosses + merc.breakdown.grades);
	});

	test("tokens and spells count, and a milestone stays when tokens are spent", async () => {
		const elite = [
			"scout",
			"soldier",
			"pyro",
			"demoman",
			"heavy",
			"engineer",
			"medic",
			"sniper",
			"spy",
		].map((cls) => [`class:elite:${cls}`, 1] as const);
		const inventory = {
			equippedSpell: null,
			spellTokens: {},
			tokens: Object.fromEntries(elite),
		};
		const first = await sync({ inventory } as Partial<RenownSyncPayload>);
		const merc = await standing(ada.steamId);
		expect(merc.breakdown.tokens).toBe(9 * 16);
		expect(merc.level).toBeGreaterThanOrEqual(5);
		expect(first.map((n) => n.title)).toContain("Pack Rat");
		// Every token spent: the points drop, the title stays.
		await sync({
			inventory: { equippedSpell: null, spellTokens: {}, tokens: {} },
		} as Partial<RenownSyncPayload>);
		const later = await standing(ada.steamId);
		expect(later.breakdown.tokens).toBe(0);
		expect(later.titles).toContain("Pack Rat");
	});

	test("the signed-in merc reads their own level", async () => {
		authSession = { user: { id: ada.id, name: ada.name } };
		const own = await request("/api/renown/collector");
		expect(own.status).toBe(200);
		expect(((await own.json()) as CollectorStanding).steamId).toBe(ada.steamId);
		authSession = null;
		expect((await request("/api/renown/collector")).status).toBe(401);
	});
});
