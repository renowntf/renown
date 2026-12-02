import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";

// The loadout store and the game server's loadout report. This file runs in
// its own `bun test` process (see package.json): it loads the app with its
// own module mocks, and Bun shares one module registry per process.

type MiddlewareContext = {
	set(name: string, value: unknown): void;
};

type IndexCall = { collection: string; keys: unknown; options: unknown };

const database = createFakeMongoClient();
const downCollections = new Set<string>();
const indexCalls: IndexCall[] = [];
const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamId = "76561198000000001";
const otherSteamId = "76561198000000002";

process.env.NODE_ENV = "production";

function createDownCollection() {
	const fail = async (): Promise<never> => {
		throw new Error("MongoDB is unavailable");
	};
	const cursor = { limit: () => cursor, sort: () => cursor, toArray: fail };
	return {
		createIndex: fail,
		find: () => cursor,
		findOne: fail,
		insertOne: fail,
		updateOne: fail,
	};
}

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) => {
			if (downCollections.has(name)) {
				return createDownCollection();
			}
			const collection = database.collection(name);
			return {
				...collection,
				createIndex: (keys: unknown, options?: unknown) => {
					indexCalls.push({ collection: name, keys, options });
					return collection.createIndex(keys, options);
				},
			};
		},
	},
}));
mock.module("@renown/env/server", () => ({
	env: {
		CORS_ORIGIN: "http://localhost:3000",
		RENOWN_SYNC_SERVER_ID: "teufort-01",
		RENOWN_SYNC_SERVER_IDS: "expeditions-01",
		RENOWN_SYNC_TOKEN: syncToken,
		RENOWN_WEB_SPELL_PURCHASES: "off",
		RENOWN_WEB_URL: "http://localhost:3000",
	},
}));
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

// The game report must never reach the network: Steam is not its business.
const realFetch = globalThis.fetch;
let fetchCalls = 0;
globalThis.fetch = Object.assign(
	async (): Promise<Response> => {
		fetchCalls += 1;
		throw new Error("No network in the loadout tests");
	},
	{ preconnect: realFetch.preconnect }
);

const { default: app } = await import("./index");
const { runtime } = await import("./http");
const { ensureReadIndexes } = await import("./store");
const { LOADOUT_COLLECTION, loadoutView, readStoredLoadout } = await import(
	"./loadout-store"
);

const authorized = { authorization: `Bearer ${syncToken}` };

const scoutItems = [
	{ defindex: 30_000, position: "misc", quality: 6 },
	{ defindex: 13, position: "primary", quality: 11, killstreak: 3, sheen: 2 },
	{ defindex: 0, position: "melee", quality: 6 },
	{ defindex: 23, position: "secondary", quality: 6 },
	{ defindex: 30_001, paint: 0xb8_38_3b, position: "head", quality: 5 },
];

function report(overrides: Record<string, unknown> = {}) {
	return {
		classId: "scout",
		items: scoutItems,
		serverId: "teufort-01",
		steamId,
		...overrides,
	};
}

async function postReport(
	body: unknown,
	headers: Record<string, string> = authorized
): Promise<Response> {
	return app.request(
		new Request("http://renown.test/api/renown/server-loadout", {
			body: typeof body === "string" ? body : JSON.stringify(body),
			headers: { "content-type": "application/json", ...headers },
			method: "POST",
		})
	);
}

function storedLoadouts(): readonly FakeMongoDocument[] {
	return database.documents(LOADOUT_COLLECTION);
}

function storedClass(
	document: FakeMongoDocument | undefined,
	classId: string
): Record<string, unknown> | undefined {
	const classes = document?.classes as Record<string, unknown> | undefined;
	return classes?.[classId] as Record<string, unknown> | undefined;
}

const soldierFromSteam = {
	items: [{ defindex: 18, position: "primary", quality: 6 }],
	seenAt: new Date("2026-11-30T10:00:00.000Z"),
	source: "steam",
};

describe("Loadout store and game server report", () => {
	beforeEach(() => {
		database.clear();
		downCollections.clear();
		indexCalls.length = 0;
		fetchCalls = 0;
	});

	afterAll(() => {
		globalThis.fetch = realFetch;
	});

	test("stores a game report as one class with source game and keeps the other classes", async () => {
		const firstSeenAt = new Date("2026-11-01T00:00:00.000Z");
		database.seed(LOADOUT_COLLECTION, [
			{ classes: { soldier: soldierFromSteam }, firstSeenAt, steamId },
		]);
		const before = Date.now();

		const response = await postReport(report());
		expect(response.status).toBe(202);
		expect(await response.json()).toEqual({ accepted: true });

		const documents = storedLoadouts();
		expect(documents).toHaveLength(1);
		const stored = documents[0];
		expect(stored?.firstSeenAt).toEqual(firstSeenAt);
		expect(storedClass(stored, "soldier")).toEqual(soldierFromSteam);
		const scout = storedClass(stored, "scout");
		expect(scout?.source).toBe("game");
		expect(scout?.seenAt).toBeInstanceOf(Date);
		expect((scout?.seenAt as Date).getTime()).toBeGreaterThanOrEqual(before);
		// Stored in loadout position order, whatever order the plugin sent.
		expect(scout?.items).toEqual([
			{ defindex: 13, killstreak: 3, position: "primary", quality: 11, sheen: 2 },
			{ defindex: 23, position: "secondary", quality: 6 },
			{ defindex: 0, position: "melee", quality: 6 },
			{ defindex: 30_001, paint: 0xb8_38_3b, position: "head", quality: 5 },
			{ defindex: 30_000, position: "misc", quality: 6 },
		]);
		expect(fetchCalls).toBe(0);
	});

	test("keeps one document per merc behind a unique steamId index", async () => {
		expect((await postReport(report())).status).toBe(202);
		expect(
			(
				await postReport(
					report({
						classId: "medic",
						items: [{ defindex: 29, position: "secondary", quality: 6 }],
					})
				)
			).status
		).toBe(202);
		expect(
			(await postReport(report({ steamId: otherSteamId }))).status
		).toBe(202);

		const documents = storedLoadouts();
		expect(documents).toHaveLength(2);
		const mine = documents.find((document) => document.steamId === steamId);
		expect(Object.keys(mine?.classes as object).sort()).toEqual([
			"medic",
			"scout",
		]);
		expect(indexCalls).toContainEqual({
			collection: LOADOUT_COLLECTION,
			keys: { steamId: 1 },
			options: { unique: true },
		});
	});

	test("replaces a class when the game reports it again", async () => {
		expect((await postReport(report())).status).toBe(202);
		const changed = [{ defindex: 45, position: "primary", quality: 6 }];
		expect((await postReport(report({ items: changed }))).status).toBe(202);

		expect(storedClass(storedLoadouts()[0], "scout")?.items).toEqual(changed);
	});

	test("creates the unique steamId index with the other read indexes at start", async () => {
		await runtime.runPromise(ensureReadIndexes);
		expect(indexCalls).toContainEqual({
			collection: LOADOUT_COLLECTION,
			keys: { steamId: 1 },
			options: { unique: true },
		});
	});

	test("refuses a report without the sync token or from an unknown server", async () => {
		const refusedHeaders: Record<string, string>[] = [
			{},
			{ authorization: "Bearer wrong-token-0123456789012345678901234567890" },
			{ authorization: syncToken },
		];
		for (const headers of refusedHeaders) {
			const response = await postReport(report(), headers);
			expect(response.status).toBe(503);
		}
		const unknown = await postReport(report({ serverId: "intruder-01" }));
		expect(unknown.status).toBe(403);
		expect(storedLoadouts()).toHaveLength(0);
	});

	test("refuses a report that is not JSON, breaks the schema or is too large", async () => {
		const notJson = await app.request(
			new Request("http://renown.test/api/renown/server-loadout", {
				body: JSON.stringify(report()),
				headers: { "content-type": "text/plain", ...authorized },
				method: "POST",
			})
		);
		expect(notJson.status).toBe(415);

		const scout = scoutItems[1];
		const invalid: unknown[] = [
			"{not json",
			report({ classId: "civilian" }),
			report({ steamId: "STEAM_0:1:1234" }),
			report({ steamId: "7656119800000000" }),
			report({ steamId: "12345678901234567" }),
			report({ items: "primary" }),
			report({ items: [scout, scout] }),
			report({ items: [{ ...scout, position: "taunt" }] }),
			report({ items: [{ ...scout, quality: 256 }] }),
			report({ items: [{ ...scout, defindex: -1 }] }),
			report({ items: [{ ...scout, defindex: 1.5 }] }),
			report({ items: [{ ...scout, paint: 0x1_00_00_00 }] }),
			report({ items: [{ ...scout, killstreak: 4 }] }),
			report({ items: [{ ...scout, australium: false }] }),
			report({ items: [{ ...scout, itemId: "4815162342" }] }),
			report({ extra: true }),
			report({ serverId: "Teufort 01" }),
			report({
				items: Array.from({ length: 10 }, (_, index) => ({
					defindex: index,
					position: "primary",
					quality: 6,
				})),
			}),
		];
		for (const body of invalid) {
			const response = await postReport(body);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({
				error: "Invalid loadout report",
			});
		}

		const tooLarge = await postReport(
			report({ padding: "x".repeat(20_000) })
		);
		expect(tooLarge.status).toBe(413);
		expect(storedLoadouts()).toHaveLength(0);
	});

	test("cleans a custom name before it is stored", async () => {
		const items = [
			{ ...scoutItems[1], customName: "  \u0007Sasha's Big Sister\n " },
			{
				customName: "N".repeat(60),
				defindex: 23,
				position: "secondary",
				quality: 6,
			},
			{ customName: " \t ", defindex: 0, position: "melee", quality: 6 },
		];
		expect((await postReport(report({ items }))).status).toBe(202);

		const stored = storedClass(storedLoadouts()[0], "scout")?.items as Record<
			string,
			unknown
		>[];
		expect(stored[0]?.customName).toBe("Sasha's Big Sister");
		expect(stored[1]?.customName).toBe("N".repeat(40));
		expect(stored[2]).toEqual({ defindex: 0, position: "melee", quality: 6 });
	});

	test("answers 503 when the database cannot store the report", async () => {
		downCollections.add(LOADOUT_COLLECTION);
		const response = await postReport(report());
		expect(response.status).toBe(503);
		expect(await response.json()).toEqual({
			error: "Could not store loadout report",
		});
	});

	test("serves the stored copy of a merc, and null when none is stored", async () => {
		database.seed(LOADOUT_COLLECTION, [
			{ classes: { soldier: soldierFromSteam }, steamId, steamPrivate: false },
		]);
		const stored = await runtime.runPromise(readStoredLoadout(steamId));
		expect(stored?.classes?.soldier as unknown).toEqual(soldierFromSteam);
		expect(stored?.steamPrivate).toBe(false);
		expect(await runtime.runPromise(readStoredLoadout(otherSteamId))).toBeNull();
	});
});

describe("Loadout view of a stored copy", () => {
	const older = new Date("2026-11-29T08:00:00.000Z");
	const newer = new Date("2026-11-30T09:30:00.000Z");
	const newest = new Date("2026-12-01T07:15:00.000Z");
	const melee = { defindex: 0, position: "melee" as const, quality: 6 };
	const primary = { defindex: 13, position: "primary" as const, quality: 6 };

	test("answers the newest class write as fetchedAt and source", () => {
		const view = loadoutView({
			classes: {
				scout: { items: [melee, primary], seenAt: newer, source: "game" },
				soldier: { items: [primary], seenAt: older, source: "steam" },
				spy: { items: [melee], seenAt: newest, source: "steam" },
			},
			steamId,
		});
		expect(view).toEqual({
			classes: {
				scout: [primary, melee],
				soldier: [primary],
				spy: [melee],
			},
			fetchedAt: newest.toISOString(),
			source: "steam",
		});
	});

	test("keeps only the classes from the sources asked for", () => {
		const view = loadoutView(
			{
				classes: {
					scout: { items: [primary], seenAt: newer, source: "game" },
					spy: { items: [melee], seenAt: newest, source: "steam" },
				},
				steamId,
			},
			["game"]
		);
		expect(view).toEqual({
			classes: { scout: [primary] },
			fetchedAt: newer.toISOString(),
			source: "game",
		});
	});

	test("answers nothing for a merc with no readable class", () => {
		expect(loadoutView(null)).toBeUndefined();
		expect(loadoutView({ steamId })).toBeUndefined();
		const broken = {
			classes: {
				heavy: { items: [primary], seenAt: "yesterday", source: "game" },
				medic: { items: [primary], seenAt: newer, source: "backpack" },
				pyro: {
					items: [{ ...primary, position: "taunt" }],
					seenAt: newer,
					source: "game",
				},
				scout: { items: [primary, primary], seenAt: newer, source: "steam" },
				sniper: { seenAt: newer, source: "game" },
			},
			steamId,
		};
		expect(
			loadoutView(broken as unknown as Parameters<typeof loadoutView>[0])
		).toBeUndefined();
	});
});
