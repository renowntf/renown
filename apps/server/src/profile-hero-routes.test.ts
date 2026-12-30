import { beforeEach, describe, expect, mock, test } from "bun:test";
import { ObjectId } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, Steam IDs and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
mock.module("@renown/env/server", () => ({
	env: {
		CORS_ORIGIN: "http://localhost:3000",
		RENOWN_FLEET: "off",
		RENOWN_FLEET_DAILY_WAKES: 60,
		RENOWN_PLAY: "open",
		// The same token and server ids as the other route tests: the game
		// server list is read once per process.
		RENOWN_SYNC_SERVER_ID: "teufort-01",
		RENOWN_SYNC_SERVER_IDS: "expeditions-01",
		RENOWN_SYNC_TOKEN: "renown-test-sync-token-012345678901234567890123",
		RENOWN_WEB_SPELL_PURCHASES: "off",
		RENOWN_WEB_URL: "http://localhost:3000",
	},
}));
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

const ada = {
	id: "66f1a0c2b3d4e5f601234568",
	name: "Example Ada",
	steamId: "76561198000031001",
};
const ben = {
	id: "hero-merc-2",
	name: "Example Ben",
	steamId: "76561198000031002",
};
const STRANGER = "76561198000031999";

async function read(path: string) {
	const response = await app.request(
		new Request(`http://renown.test/api/renown${path}`)
	);
	return {
		cache: response.headers.get("cache-control"),
		data: (await response.json()) as Record<string, unknown>,
		status: response.status,
	};
}

async function save(body: unknown) {
	const response = await app.request(
		new Request("http://renown.test/api/renown/profile", {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json" },
			method: "POST",
		})
	);
	return {
		data: (await response.json()) as Record<string, unknown>,
		status: response.status,
	};
}

beforeEach(() => {
	database.clear();
	authSession = { user: { id: ada.id, name: ada.name } };
	const mercs = [ada, ben];
	database.seed(
		"account",
		mercs.map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			// The Steam sign-in keeps an id it made itself as an ObjectId.
			userId: merc === ada ? new ObjectId(ada.id) : merc.id,
		}))
	);
	database.seed(
		"user",
		mercs.map((merc, index) => ({
			_id: merc.id,
			createdAt: new Date(Date.UTC(2026, 8, 20 - index)),
			email: `${merc.id}@example.com`,
			name: merc.name,
		}))
	);
});

describe("profile stat picks", () => {
	test("a save is what every visitor reads, in order", async () => {
		const picks = ["rankAllTime", "damage", "tanksDestroyed"];
		const saved = await save({ statDisplays: picks });
		expect(saved.status).toBe(202);
		expect(saved.data).toEqual({ saved: true, statDisplays: picks });

		authSession = null;
		const seen = await read(`/profile/player/${ada.steamId}`);
		expect(seen.status).toBe(200);
		expect(seen.data).toEqual({ statDisplays: picks, steamId: ada.steamId });
		expect(seen.cache).toContain("public");
		expect(
			(await read(`/profile/player/${ben.steamId}`)).data.statDisplays
		).toEqual([]);
	});

	test("a second save replaces the first and an empty one clears it", async () => {
		await save({ badges: [], statDisplays: ["kills", "damage"] });
		await save({ statDisplays: ["damage", "kills"] });
		await save({ statDisplays: ["damage", "kills"] });
		expect(database.documents("renown_profiles")).toHaveLength(1);
		// Only a save that names badges touches them.
		expect(database.documents("renown_profiles")[0]).toMatchObject({
			badges: [],
			statDisplays: ["damage", "kills"],
		});
		await save({ statDisplays: [] });
		expect(
			(await read(`/profile/player/${ada.steamId}`)).data.statDisplays
		).toEqual([]);
	});

	test("unknown, repeated and too many stats are refused, nothing saved", async () => {
		for (const statDisplays of [
			["damage", "nope"],
			["damage", "damage"],
			["damage", "kills", "assists", "healing", "revives", "deaths", "points"],
			"damage",
		]) {
			expect((await save({ statDisplays })).status).toBe(400);
		}
		expect(database.documents("renown_profiles")).toHaveLength(0);
	});

	test("nobody saves without signing in", async () => {
		authSession = null;
		expect((await save({ statDisplays: ["damage"] })).status).toBe(401);
		expect(database.documents("renown_profiles")).toHaveLength(0);
	});

	test("old picks that are gone fall away, a bad Steam ID is refused", async () => {
		database.seed("renown_profiles", [
			{ _id: ada.id, statDisplays: ["retired", "damage", "damage"] },
		]);
		expect(
			(await read(`/profile/player/${ada.steamId}`)).data.statDisplays
		).toEqual(["damage"]);
		expect((await read("/profile/player/ada")).status).toBe(400);
	});
});

describe("Renown ID card", () => {
	test("tells the number, the name, the title and the total", async () => {
		database.seed("renown_cosmetics", [
			{
				_id: ada.steamId,
				equipped: { title: "title-contributor" },
				owned: ["title-contributor"],
			},
		]);
		const card = await read(`/member-card/${ada.steamId}`);
		expect(card.status).toBe(200);
		expect(card.data).toEqual({
			firstSignInAt: "2026-09-20T00:00:00.000Z",
			name: ada.name,
			number: 2,
			role: "Contributor",
			steamId: ada.steamId,
			total: 2,
		});
		// Nothing private: not the address, not the account ID.
		expect(JSON.stringify(card.data)).not.toContain("@");
		expect(JSON.stringify(card.data)).not.toContain(ada.id);
		expect((await read(`/member-card/${ben.steamId}`)).data).toMatchObject({
			number: 1,
			role: "Merc",
		});
	});

	test("asking again gives the same number and changes no account", async () => {
		const users = structuredClone(database.documents("user"));
		const first = await read(`/member-card/${ada.steamId}`);
		const second = await read(`/member-card/${ada.steamId}`);
		expect(second.data).toEqual(first.data);
		expect(database.documents("renown_member_numbers")).toHaveLength(2);
		expect(database.documents("user")).toEqual(users);
	});

	test("somebody without an account has no card", async () => {
		expect((await read(`/member-card/${STRANGER}`)).data).toEqual({
			number: null,
			steamId: STRANGER,
		});
		expect((await read("/member-card/7")).status).toBe(400);
	});
});
