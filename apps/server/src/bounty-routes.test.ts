import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import { ROBOT_BOUNTY_CONTRACTS } from "@renown/game-data";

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
	id: "bounty-merc-1",
	name: "Example Hunter",
	steamId: "76561198000008001",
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
	contractXp?: { id: string; title: string; xp: number }[];
	mastery?: unknown[];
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
	return data.contractXp ?? [];
}

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
});

afterAll(() => {
	setSystemTime();
});

const bounty = ROBOT_BOUNTY_CONTRACTS.find((row) => !row.parent);
const bonus = ROBOT_BOUNTY_CONTRACTS.find((row) => row.parent === bounty?.id);
if (!(bounty?.id && bonus?.id)) {
	throw new Error("No robot bounty to test with");
}
const bountyId: string = bounty.id;
const bonusId: string = bonus.id;
const done = (id: string, goal: number) => ({
	completed: true,
	id,
	progress: goal,
});

describe("Robot bounties on game servers", () => {
	test("every bounty and bonus objective goes to game servers", async () => {
		const response = await request(
			"/api/renown/server-config?serverId=teufort-01",
			{ headers: { authorization: `Bearer ${syncToken}` } }
		);
		expect(response.status).toBe(200);
		const config = (await response.json()) as {
			contracts: {
				event: string;
				filters: Record<string, string>;
				id: string;
				mission: string;
				parent: string;
				points: number;
				target: number;
			}[];
		};
		expect(config.contracts.length).toBeLessThanOrEqual(512);
		const ids = new Set(config.contracts.map((c) => c.id));
		for (const row of ROBOT_BOUNTY_CONTRACTS) {
			expect(ids.has(row.id ?? "")).toBe(true);
		}
		const sent = config.contracts.find((c) => c.id === bountyId);
		expect(sent).toMatchObject({
			event: "renown_robot_destroyed",
			mission: bounty.mission,
			parent: "",
			target: 100,
		});
		expect(sent?.filters.robot).toBe(bounty.filters?.robot);
		const sentBonus = config.contracts.find((c) => c.id === bonusId);
		expect(sentBonus?.parent).toBe(bountyId);
		expect(sentBonus?.points).toBe(bonus.points);
	});

	test("a finished bounty pays its XP once, bonus objectives pay nothing", async () => {
		expect(
			await sync({
				contracts: [{ completed: false, id: bountyId, progress: 40 }],
			})
		).toEqual([]);
		const paid = await sync({
			contracts: [done(bountyId, 100), done(bonusId, bonus.goal ?? 1)],
		});
		expect(paid).toMatchObject([
			{
				id: bountyId,
				title: bounty.reward?.title ?? "",
				xp: bounty.reward?.bonusXp ?? 0,
			},
		]);
		expect(paid[0]?.xp).toBeGreaterThan(0);
		// The next sync, from this or another server, does not pay it again.
		expect(await sync({ contracts: [done(bountyId, 100)] })).toEqual([]);
		expect(
			await sync({
				contracts: [done(bountyId, 100)],
				serverId: "expeditions-01",
			})
		).toEqual([]);
		expect(database.documents("renown_contract_payouts")).toHaveLength(1);
	});

	test("a mastery rank is not paid twice through contract XP", async () => {
		expect(
			await sync({ contracts: [done("class-mastery-pyro-1", 100)] })
		).toEqual([]);
	});

	test("bounty progress past its goal is refused", async () => {
		const response = await request("/api/renown/server-sync", {
			body: JSON.stringify(
				syncBody({
					contracts: [{ completed: true, id: bountyId, progress: 101 }],
				})
			),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(response.status).toBe(400);
	});
});
