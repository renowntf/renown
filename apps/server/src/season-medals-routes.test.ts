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
	COLLECTOR_POINTS,
	type CollectorStanding,
	type PortalSnapshot,
	SEASON_CONTRACTS,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { startingXp } from "./test-helpers/sync-payload";

// The season contracts start over with every season, and the game server's
// report then replaces what the merc had finished. Their medals went with it.
//
// Example data only: the mercs, servers and dates below are made up.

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
const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	CORS_ORIGIN: ORIGIN,
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: ORIGIN,
	STEAM_API_KEY: undefined as string | undefined,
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

const merc = {
	id: "medal-merc-1",
	name: "Example Merc",
	steamId: "76561198000046001",
};

// The launch season ends on 15 January 2027. Then Season 2 starts.
const DECEMBER = Date.parse("2026-12-20T12:00:00.000Z");
const SEASON_2 = Date.parse("2027-01-20T12:00:00.000Z");
const KILL_FEED = "season-kill-feed";
const TANKS = "season-tank-buster";
const ONE = COLLECTOR_POINTS.medal;
let clock = DECEMBER;
let sequence = 0;

function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(ms));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

/** A game server's report in the season of the clock: these are complete.
 * Answers with the tiers of the Decorated coins it hands out. */
async function finish(ids: readonly string[], serverId = "teufort-01") {
	sequence += 1;
	setClock(clock + 60_000);
	const contracts = SEASON_CONTRACTS.map(({ goal, id }) => ({
		completed: ids.includes(id),
		id,
		progress: ids.includes(id) ? goal : 0,
	}));
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts,
			map: "mvm_decoy",
			mode: "rift",
			seasonNumber: clock < SEASON_2 ? 1 : 2,
			sequence,
			serverId,
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as {
		achievements?: { id: string; tier: number }[];
		error?: string;
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return (data.achievements ?? [])
		.filter(({ id }) => id === "decorated")
		.map(({ tier }) => tier);
}

/** The points of the merc's medals in their Collector level. */
async function medalPoints(): Promise<number> {
	const response = await request(
		`/api/renown/collector/player/${merc.steamId}`
	);
	expect(response.status).toBe(200);
	return ((await response.json()) as CollectorStanding).breakdown.medals;
}

/** The merc's Decorated achievement: its coins and season medals so far. */
async function decorated() {
	const response = await request(
		`/api/renown/achievements/player/${merc.steamId}`
	);
	expect(response.status).toBe(200);
	const { achievements } = (await response.json()) as {
		achievements: { id: string; tier: number; value: number }[];
	};
	const { tier, value } = achievements.find(({ id }) => id === "decorated") ?? {
		tier: -1,
		value: 0,
	};
	return { tier, value };
}

/** The medals the portal gives the Book. */
async function bookMedals(): Promise<PortalSnapshot["seasonMedals"]> {
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	return ((await response.json()) as PortalSnapshot).seasonMedals;
}

beforeEach(() => {
	database.clear();
	authSession = { user: merc };
	sequence = 0;
	setClock(DECEMBER);
	database.seed("account", [
		{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Season medals", () => {
	test("a medal stays when the next season starts its contract over", async () => {
		await finish([KILL_FEED]);
		const medals = [{ contractId: KILL_FEED, season: 1 }];
		expect(await bookMedals()).toEqual(medals);
		expect(await medalPoints()).toBe(ONE);

		setClock(SEASON_2);
		expect(await bookMedals()).toEqual(medals);
		await finish([]);
		expect(await bookMedals()).toEqual(medals);
		expect(await medalPoints()).toBe(ONE);
	});

	test("the same contract in two seasons is two medals", async () => {
		await finish([KILL_FEED]);
		setClock(SEASON_2);
		await finish([KILL_FEED, TANKS]);
		const medals = await bookMedals();
		expect(medals).toHaveLength(3);
		expect(medals).toContainEqual({ contractId: KILL_FEED, season: 1 });
		expect(medals).toContainEqual({ contractId: KILL_FEED, season: 2 });
		expect(medals).toContainEqual({ contractId: TANKS, season: 2 });
		expect(await medalPoints()).toBe(3 * ONE);
	});

	test("one contract counts once, however often it is reported", async () => {
		await finish([KILL_FEED]);
		await finish([KILL_FEED]);
		await finish([KILL_FEED], "expeditions-01");
		expect(await medalPoints()).toBe(ONE);
		// One server knows the new season, the other still has the old report.
		setClock(SEASON_2);
		await finish([]);
		expect(await medalPoints()).toBe(ONE);
	});

	test("Decorated counts the medals of every season", async () => {
		const five = SEASON_CONTRACTS.slice(0, 5).map(({ id }) => id);
		expect(await finish(five.slice(0, 4))).toEqual([0]);
		expect(await decorated()).toEqual({ tier: 0, value: 4 });

		// The next season starts its contracts over: the four medals stay, and
		// the first one again is the fifth.
		setClock(SEASON_2);
		expect(await finish([])).toEqual([]);
		expect(await decorated()).toEqual({ tier: 0, value: 4 });
		expect(await finish(five.slice(0, 1))).toEqual([1]);
		expect(await decorated()).toEqual({ tier: 1, value: 5 });

		// Every coin is handed out once, however often the report comes.
		expect(await finish(five.slice(0, 1))).toEqual([]);
		expect(await finish(five.slice(0, 1), "expeditions-01")).toEqual([]);
	});

	test("a medal from before this list was read counts", async () => {
		const entry = (key: string) => ({
			_id: `${merc.steamId}:${key}`,
			amount: 9,
			applied: true,
			at: new Date(DECEMBER),
			key,
			reason: "Contract",
			steamId: merc.steamId,
		});
		database.seed("renown_bar_ledger", [
			entry(`contract:${TANKS}:season-1`),
			// Paid once a season too, and no season medals.
			entry("contract:smissmas-naughty-list:season-1"),
			entry("contract:example-bounty:season-1"),
			entry("contract:example-daily:2026-12-20"),
		]);
		setClock(SEASON_2);
		expect(await bookMedals()).toEqual([{ contractId: TANKS, season: 1 }]);
		expect(await medalPoints()).toBe(ONE);
	});

	test("a finished contract whose bars are not paid yet counts", async () => {
		await finish([KILL_FEED]);
		database.clear("renown_bar_ledger");
		expect(await bookMedals()).toEqual([{ contractId: KILL_FEED, season: 1 }]);
		expect(await medalPoints()).toBe(ONE);
	});

	test("a contract paid outside a season is one medal", async () => {
		await finish([KILL_FEED]);
		database.clear("renown_bar_ledger");
		database.seed("renown_bar_ledger", [
			{
				_id: `${merc.steamId}:contract:${KILL_FEED}:season-0`,
				amount: 9,
				applied: true,
				at: new Date(DECEMBER),
				key: `contract:${KILL_FEED}:season-0`,
				reason: "Contract",
				steamId: merc.steamId,
			},
		]);
		expect(await bookMedals()).toEqual([{ contractId: KILL_FEED, season: 1 }]);
		expect(await medalPoints()).toBe(ONE);
	});

	test("the medal stays in the profile showcase", async () => {
		await finish([KILL_FEED]);
		setClock(SEASON_2);
		await finish([]);
		const badge = SEASON_CONTRACTS.find(({ id }) => id === KILL_FEED)?.badge;
		const response = await request("/api/renown/showcase");
		expect(response.status).toBe(200);
		const { choices } = (await response.json()) as { choices: string[] };
		expect(choices).toContain(`medal:${badge}`);
	});

	test("a guest is given no medals", async () => {
		await finish([KILL_FEED]);
		authSession = null;
		expect(await bookMedals()).toBeUndefined();
	});
});
