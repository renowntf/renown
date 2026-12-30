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
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	ROBOT_BOUNTY_CONTRACTS,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";
import { seasonSyncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, XP and dates below are made up.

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
		api: { getSession: async () => withPassedStep(authSession) },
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

// Automated seasons from 1 Aug 2026: 20 Nov 2026 is in Season 3 (November),
// 1 Dec 2026 starts Season 4.
const NOVEMBER = Date.parse("2026-11-20T12:00:00.000Z");
const DECEMBER = Date.parse("2026-12-01T00:05:00.000Z");
let clock = NOVEMBER;
let sequence = 0;

const merc = {
	id: "season-merc-1",
	name: "Example Merc",
	steamId: "76561198000009001",
};

function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(clock));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface SyncAnswer {
	contractXp?: { id: string; title: string; xp: number }[];
	error?: string;
}

async function sync(fields: Partial<RenownSyncPayload> = {}) {
	sequence += 1;
	setClock(clock + 60_000);
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: seasonSyncXp(0),
			...fields,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as SyncAnswer;
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data.contractXp ?? [];
}

async function seasonBoard() {
	const response = await request("/api/renown/leaderboards?scope=season");
	expect(response.status).toBe(200);
	return ((await response.json()) as { entries: { value: number }[] }).entries;
}

async function myProgression() {
	authSession = { user: { id: merc.id, name: merc.name } };
	const response = await request("/api/renown/portal");
	expect(response.status).toBe(200);
	const snapshot = (await response.json()) as {
		progression: { seasonPassLevel: number; seasonXp: number };
		season: { number: number };
	};
	return snapshot;
}

async function serverSeason() {
	const response = await request(
		"/api/renown/server-config?serverId=teufort-01",
		{ headers: { authorization: `Bearer ${syncToken}` } }
	);
	expect(response.status).toBe(200);
	return ((await response.json()) as { season: { number: number } }).season;
}

async function useAutomatedSeasons(season: object = MONTHLY_FROM_AUGUST) {
	await database.collection("renown_game_config").insertOne({
		...DEFAULT_ADMIN_CONFIG,
		_id: "current",
		season,
	});
}

/** Another merc's season board row from before seasons were numbered. */
async function storeUntaggedSeasonRow() {
	await database.collection("renown_leaderboard_entries").insertOne({
		_id: "legacy-row",
		displayName: "Steam 009002",
		mapId: "global",
		mode: "global",
		scope: "season",
		steamId: "76561198000009002",
		unit: "level",
		updatedAt: new Date(NOVEMBER),
		value: 12,
	});
}

beforeEach(async () => {
	database.clear();
	authSession = null;
	sequence = 0;
	setClock(NOVEMBER);
	await database.collection("account").insertOne({
		_id: "account-1",
		accountId: merc.steamId,
		providerId: "steam",
		userId: merc.id,
	});
});

afterAll(() => {
	setSystemTime();
});

const bounty = ROBOT_BOUNTY_CONTRACTS.find((row) => !row.parent);
if (!(bounty?.id && bounty.cadence === "season")) {
	throw new Error("No season bounty to test with");
}
const bountyId: string = bounty.id;
const bountyDone = { completed: true, id: bountyId, progress: 100 };

describe("Automated monthly seasons", () => {
	test("game servers are told the season in force, and the next one on the 1st", async () => {
		await useAutomatedSeasons();
		expect((await serverSeason()).number).toBe(3);
		setClock(DECEMBER);
		expect((await serverSeason()).number).toBe(4);
	});

	test("season XP and the season board start over with a new season", async () => {
		await useAutomatedSeasons();
		await sync({ seasonNumber: 3, xp: seasonSyncXp(20_000) });
		expect(await seasonBoard()).toHaveLength(1);
		const november = await myProgression();
		expect(november.season.number).toBe(3);
		expect(november.progression.seasonXp).toBe(20_000);
		expect(november.progression.seasonPassLevel).toBeGreaterThan(1);

		setClock(DECEMBER);
		expect(await seasonBoard()).toHaveLength(0);
		const december = await myProgression();
		expect(december.season.number).toBe(4);
		expect(december.progression.seasonXp).toBe(0);
		expect(december.progression.seasonPassLevel).toBe(1);

		// The first sync of the new season puts the merc back on the board.
		await sync({ seasonNumber: 4, xp: seasonSyncXp(500) });
		expect(await seasonBoard()).toHaveLength(1);
		expect((await myProgression()).progression.seasonXp).toBe(500);
	});

	test("a game server still counting last season stays off the new board", async () => {
		await useAutomatedSeasons();
		setClock(DECEMBER);
		await sync({ seasonNumber: 3, xp: seasonSyncXp(20_000) });
		expect(await seasonBoard()).toHaveLength(0);
		expect((await myProgression()).progression.seasonXp).toBe(0);
	});

	test("a season contract pays once per season", async () => {
		await useAutomatedSeasons();
		const paid = await sync({ contracts: [bountyDone], seasonNumber: 3 });
		expect(paid.map((entry) => entry.id)).toEqual([bountyId]);
		expect(await sync({ contracts: [bountyDone], seasonNumber: 3 })).toEqual(
			[]
		);

		setClock(DECEMBER);
		const again = await sync({ contracts: [bountyDone], seasonNumber: 4 });
		expect(again.map((entry) => entry.id)).toEqual([bountyId]);
		expect(database.documents("renown_contract_payouts")).toHaveLength(2);
	});

	test("in manual mode nothing rolls over and untagged rows stay on the board", async () => {
		await useAutomatedSeasons({ ...MONTHLY_FROM_AUGUST, mode: "manual" });
		await storeUntaggedSeasonRow();
		expect((await serverSeason()).number).toBe(0);
		await sync({ xp: seasonSyncXp(20_000) });
		expect(await seasonBoard()).toHaveLength(2);
		setClock(DECEMBER);
		expect((await serverSeason()).number).toBe(0);
		expect(await seasonBoard()).toHaveLength(2);
		expect((await myProgression()).progression.seasonXp).toBe(20_000);
	});
});

describe("The launch season", () => {
	// No saved config: the default season, Season 1 to 15 January 2027.
	const JANUARY_15 = Date.parse("2027-01-15T23:58:00.000Z");
	const JANUARY_16 = Date.parse("2027-01-16T00:05:00.000Z");

	test("Season 1 runs to 15 January, then Season 2 starts", async () => {
		setClock(DECEMBER);
		expect(await serverSeason()).toMatchObject({
			endDate: "2027-01-15",
			number: 1,
		});
		setClock(JANUARY_15);
		expect((await serverSeason()).number).toBe(1);
		setClock(JANUARY_16);
		expect(await serverSeason()).toMatchObject({
			endDate: "2027-02-15",
			number: 2,
			startDate: "2027-01-16",
		});
	});

	test("preseason progress does not count in Season 1", async () => {
		setClock(DECEMBER);
		// Rows stored before seasons were numbered are Season 0's (the
		// preseason), and so is a game server still counting it. An untagged
		// sync is taken to be in the season in force (routes/game-server-sync.ts).
		await storeUntaggedSeasonRow();
		await sync({ seasonNumber: 0, xp: seasonSyncXp(20_000) });
		expect(await seasonBoard()).toHaveLength(0);
		expect((await myProgression()).progression.seasonXp).toBe(0);
		await sync({ seasonNumber: 1, xp: seasonSyncXp(500) });
		expect((await myProgression()).season.number).toBe(1);
		expect((await myProgression()).progression.seasonXp).toBe(500);
	});

	test("Admin saves an end date in automated mode, after the start only", async () => {
		authSession = {
			user: { id: "admin-1", name: "Example Admin", role: "admin" },
		} as AuthSession;
		const save = async (body: object) =>
			await request("/api/renown/admin/config", {
				body: JSON.stringify(body),
				headers: { "content-type": "application/json" },
				method: "POST",
			});
		const later = { ...DEFAULT_SEASON, endDate: "2027-01-31" };
		const saved = await save({ season: later, version: null });
		expect(saved.status).toBe(202);
		expect(await saved.json()).toMatchObject({
			seasonMonthlyFrom: "2027-02-01",
		});
		const read = await request("/api/renown/admin/config");
		const answer = (await read.json()) as {
			season: object;
			seasonMonthlyFrom: string;
			version: string;
		};
		expect(answer.season).toMatchObject({
			endDate: "2027-01-31",
			mode: "automated",
		});
		expect(answer.seasonMonthlyFrom).toBe("2027-02-01");
		// The page sends the answer's own fields back with the config.
		const again = await save({
			saved: true,
			season: answer.season,
			seasonMonthlyFrom: answer.seasonMonthlyFrom,
			version: answer.version,
		});
		expect(again.status).toBe(202);
		const { version } = (await again.json()) as { version: string };
		for (const endDate of ["2026-12-01", "2026-11-30"]) {
			const refused = await save({ season: { ...DEFAULT_SEASON, endDate } });
			expect(refused.status).toBe(400);
			expect(((await refused.json()) as { error: string }).error).toContain(
				"end date"
			);
		}
		// Manual mode has no monthly line.
		const manual = await save({
			season: { ...DEFAULT_SEASON, mode: "manual" },
			version,
		});
		expect(await manual.json()).toMatchObject({ seasonMonthlyFrom: null });
	});
});
