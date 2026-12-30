import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import { SERVICE_BADGE_XP } from "@renown/game-data";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { startingXp } from "./test-helpers/sync-payload";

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

// The merc first played on 30 Nov 2024, so 30 Nov 2026 is their second
// anniversary.
const FIRST_DAY = new Date("2024-11-30T18:00:00.000Z");
const DAY_BEFORE = Date.parse("2026-11-29T12:00:00.000Z");
const ANNIVERSARY = Date.parse("2026-11-30T09:00:00.000Z");
let clock = DAY_BEFORE;
let sequence = 0;

const merc = {
	id: "service-merc-1",
	name: "Example Veteran",
	steamId: "76561198000011001",
};

function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(clock));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface BadgeNews {
	id: string;
	name: string;
	xp: number;
	years: number;
}

async function sync(serverId = "teufort-01"): Promise<BadgeNews[]> {
	sequence += 1;
	setClock(clock + 60_000);
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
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
		error?: string;
		serviceBadges?: BadgeNews[];
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data.serviceBadges ?? [];
}

interface Standing {
	anniversaryToday: boolean;
	badge: { id: string; metal: string; name: string } | null;
	badges: { id: string }[];
	daysToNext: number | null;
	since: string | null;
	source: string | null;
	years: number;
}

async function publicStanding(steamId = merc.steamId): Promise<Standing> {
	const response = await request(`/api/renown/service/player/${steamId}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Standing;
}

async function seedFirstPlay() {
	await database.collection("renown_server_progress").insertOne({
		_id: "progress-1",
		firstSeenAt: FIRST_DAY,
		sequence: 0,
		serverId: "teufort-01",
		steamId: merc.steamId,
		syncedAt: FIRST_DAY,
	});
}

async function linkSteam() {
	await database.collection("account").insertOne({
		_id: "account-1",
		accountId: merc.steamId,
		providerId: "steam",
		userId: merc.id,
	});
}

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	setClock(DAY_BEFORE);
});

afterAll(() => {
	setSystemTime();
});

describe("Years of Service", () => {
	test("a merc with no record has served no years", async () => {
		const standing = await publicStanding("76561198000011999");
		expect(standing).toMatchObject({ badge: null, since: null, years: 0 });
		expect((await request("/api/renown/service/player/nope")).status).toBe(400);
		expect((await request("/api/renown/service")).status).toBe(401);
	});

	test("years count from the first day a game server reported the merc", async () => {
		await seedFirstPlay();
		const before = await publicStanding();
		expect(before.since).toBe("2024-11-30");
		expect(before.years).toBe(1);
		expect(before.badge?.name).toBe("One-Year Club");
		expect(before.daysToNext).toBe(1);
		// The public answer never says where the date came from.
		expect(before.source).toBeNull();

		setClock(ANNIVERSARY);
		const after = await publicStanding();
		expect(after.years).toBe(2);
		expect(after.anniversaryToday).toBe(true);
		expect(after.badge).toMatchObject({
			id: "service-2",
			metal: "silver",
			name: "Two-Year Club",
		});
		expect(after.badges.map((badge) => badge.id)).toEqual([
			"service-1",
			"service-2",
		]);
	});

	test("each club badge pays its XP once, to one game server", async () => {
		await seedFirstPlay();
		expect(await sync()).toEqual([
			{
				id: "service-1",
				name: "One-Year Club",
				xp: SERVICE_BADGE_XP,
				years: 1,
			},
		]);
		expect(await sync()).toEqual([]);

		setClock(ANNIVERSARY);
		expect(await sync("expeditions-01")).toEqual([
			{
				id: "service-2",
				name: "Two-Year Club",
				xp: SERVICE_BADGE_XP,
				years: 2,
			},
		]);
		expect(await sync()).toEqual([]);
		expect(database.documents("renown_service_badges")).toHaveLength(2);
	});

	test("a new merc's first sync starts the count and pays nothing", async () => {
		expect(await sync()).toEqual([]);
		const standing = await publicStanding();
		expect(standing.since).toBe("2026-11-29");
		expect(standing.years).toBe(0);
		expect(standing.daysToNext).toBe(365);
	});

	test("enlisting counts as the first day, and the merc sees where it came from", async () => {
		await database.collection("renown_enlistments").insertOne({
			_id: merc.id,
			email: null,
			enlistedAt: new Date("2025-06-01T08:00:00.000Z"),
			name: merc.name,
			number: 1,
			region: null,
			steamId: null,
			updatedAt: new Date("2025-06-01T08:00:00.000Z"),
		});
		authSession = { user: { id: merc.id, name: merc.name } };
		const response = await request("/api/renown/service");
		expect(response.status).toBe(200);
		const own = (await response.json()) as Standing;
		expect(own).toMatchObject({
			since: "2025-06-01",
			source: "enlisted",
			years: 1,
		});
	});

	test("a club badge can be shown off only once it is earned", async () => {
		await seedFirstPlay();
		await linkSteam();
		authSession = { user: { id: merc.id, name: merc.name } };
		const save = async () => {
			const response = await request("/api/renown/showcase", {
				body: JSON.stringify({ slots: ["service:1", "service:2"] }),
				headers: { "content-type": "application/json" },
				method: "PUT",
			});
			expect(response.status).toBe(200);
			return ((await response.json()) as { slots: string[] }).slots;
		};
		expect(await save()).toEqual(["service:1"]);
		setClock(ANNIVERSARY);
		// Both are earned by now: one badge, at the years reached.
		expect(await save()).toEqual(["service:2"]);
	});
});
