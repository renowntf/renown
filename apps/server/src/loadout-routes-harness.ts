import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import { cleanStrangeCounters } from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { startingXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, backpacks and items below are made up.

interface AuthSession {
	session?: { id: string };
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;
const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

export const testEnv = {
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
	STEAM_API_KEY: steamKey as string | undefined,
};

function mockModules(): void {
	mock.module("@renown/db", () => ({
		client: { collection: (name: string) => database.collection(name) },
	}));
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
}
mockModules();

const { default: app } = await import("./index");
export const { forgetSteamLoadouts, settleSteamReads } = await import(
	"./steam-loadout-cache"
);
export const { pumpSteamQueue, steamQueueLength } = await import(
	"./steam-loadout-queue"
);

export const merc = {
	id: "loadout-merc-1",
	name: "Example Merc",
	steamId: "76561198000077001",
};
export const other = {
	id: "loadout-merc-2",
	name: "Example Other",
	steamId: "76561198000077002",
};
/** A merc with a Renown account but no Steam link. */
export const EMAIL_ONLY = { id: "loadout-email-only", name: "Example Email" };
export const START = Date.parse("2027-05-03T12:00:00.000Z");
export const HOUR = 3_600_000;

/** A public backpack: a few equipped items, and some that are not. */
export const BACKPACK = {
	result: {
		items: [
			// Strange Professional Killstreak Rocket Launcher, named.
			{
				attributes: [
					{ defindex: 2025, float_value: 3, value: 1077936128 },
					{ defindex: 2014, float_value: 2, value: 1073741824 },
					{ defindex: 214, value: 1234 },
				],
				custom_name: "Example Launcher",
				defindex: 205,
				equipped: [{ class: 3, slot: 0 }],
				id: 111,
				original_id: 111,
				quality: 11,
			},
			// A hat painted Team Spirit, worn by two classes.
			{
				attributes: [
					{ defindex: 142, float_value: 12_073_019, value: 1262279355 },
					{ defindex: 261, float_value: 5_801_378, value: 1253905524 },
				],
				defindex: 378,
				equipped: [
					{ class: 3, slot: 7 },
					{ class: 6, slot: 7 },
				],
				quality: 6,
			},
			// An Australium Minigun.
			{
				attributes: [{ defindex: 2027, float_value: 1, value: 1065353216 }],
				defindex: 15,
				equipped: [{ class: 6, slot: 0 }],
				quality: 11,
			},
			// Equipped in the taunt slot: not worn.
			{ defindex: 463, equipped: [{ class: 3, slot: 11 }], quality: 6 },
			// Not equipped.
			{ defindex: 5021, quality: 6 },
			// Malformed: left out on its own.
			{ defindex: "lots", equipped: [{ class: 3, slot: 1 }] },
			{ defindex: 9, equipped: "everywhere" },
		],
		num_backpack_slots: 300,
		status: 1,
	},
};

export type SteamReply = () => Response | Promise<Response>;
export const steamReplies = new Map<string, SteamReply>();
/** Steam calls made in this test, profile summaries aside. */
export const steam = { calls: 0 };

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	if (url.pathname.includes("ISteamUser/GetPlayerSummaries")) {
		// A sync also reads the merc's profile country, at most once a day
		// (country-store.ts): not a backpack read, and none is set here.
		return Promise.resolve(Response.json({ response: { players: [] } }));
	}
	steam.calls += 1;
	if (
		url.searchParams.get("key") !== steamKey ||
		!url.pathname.includes("IEconItems_440/GetPlayerItems")
	) {
		return Promise.resolve(new Response("Forbidden", { status: 403 }));
	}
	const reply = steamReplies.get(url.searchParams.get("steamid") ?? "");
	return Promise.resolve(
		reply ? reply() : Response.json({ result: { status: 18 } })
	);
}

export const PUBLIC_REPLY: SteamReply = () => Response.json(BACKPACK);
export const PRIVATE_REPLY: SteamReply = () =>
	Response.json(
		{ result: { status: 15, statusDetail: "Permission denied" } },
		{ status: 403 }
	);
/** A public backpack with only a Soldier primary. */
export const SMALL_REPLY: SteamReply = () =>
	Response.json({
		result: {
			items: [{ defindex: 513, equipped: [{ class: 3, slot: 0 }], quality: 6 }],
			status: 1,
		},
	});
export const DOWN_REPLY: SteamReply = () => new Response("{}", { status: 502 });

export function setClock(ms: number) {
	setSystemTime(new Date(ms));
}

export function signIn(who: { id: string; name: string }, session?: string) {
	authSession = {
		...(session ? { session: { id: session } } : {}),
		user: { id: who.id, name: who.name },
	};
}

export function signOut() {
	authSession = null;
}

async function get(path: string): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`));
}

export async function me(refresh = false) {
	const response = await get(
		`/api/renown/loadout/me${refresh ? "?refresh=1" : ""}`
	);
	return {
		body: (await response.json()) as Record<string, unknown>,
		response,
	};
}

export async function player(steamId: string, refresh = false) {
	const response = await get(
		`/api/renown/loadout/player/${steamId}${refresh ? "?refresh=1" : ""}`
	);
	return {
		body: (await response.json()) as Record<string, unknown>,
		response,
	};
}

let sequence = 0;

/** A game server's sync; the Steam reads it starts are waited for. */
export async function sync(
	steamId: string,
	extra: Record<string, unknown> = {}
) {
	sequence += 1;
	const response = await app.request(
		new Request("http://renown.test/api/renown/server-sync", {
			body: JSON.stringify({
				contracts: [],
				map: "mvm_decoy",
				mode: "rift",
				sequence,
				serverId: "teufort-01",
				stats: {},
				steamId,
				syncedAt: new Date().toISOString(),
				xp: startingXp(),
				...extra,
			}),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		})
	);
	await settleSteamReads();
	return response.status;
}

/** A game server asking a joining merc's config; reads are waited for. */
export async function join(steamId: string) {
	const response = await app.request(
		new Request(
			`http://renown.test/api/renown/player-config?serverId=teufort-01&steamId=${steamId}`,
			{ headers: { authorization: `Bearer ${syncToken}` } }
		)
	);
	await settleSteamReads();
	return response.status;
}

export const SOLDIER_REPORT = {
	classId: "soldier",
	items: [
		{ defindex: 18, quality: 0, slot: 0 },
		{ defindex: 133, quality: 6, slot: -1 },
		{ defindex: 6, quality: 0, slot: 2 },
		{ defindex: 378, quality: 6, slot: -1 },
		{ defindex: 183, quality: 6, slot: -1 },
	],
};

/**
 * The site's reader of this answer (apps/web use-tf-loadout.ts parseTfLoadout,
 * parseTfSource, and loadout-upgrades.ts parseLastRun), with the same rules.
 * An answer it reads back unchanged is one the site shows as sent. `asOf` is
 * new: the site does not read it yet.
 */
function siteReads(value: Record<string, unknown>) {
	const positions = new Set([
		"building",
		"head",
		"melee",
		"misc",
		"misc2",
		"pda",
		"pda2",
		"primary",
		"secondary",
	]);
	const whole = (v: unknown) =>
		typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
	const classes: Record<string, Record<string, unknown>[]> = {};
	for (const [classId, list] of Object.entries(
		value.classes as Record<string, unknown[]>
	)) {
		const items: Record<string, unknown>[] = [];
		for (const raw of list) {
			const entry = raw as Record<string, unknown>;
			const defindex = whole(entry.defindex);
			if (defindex === undefined || !positions.has(entry.position as string)) {
				continue;
			}
			const item: Record<string, unknown> = {
				defindex,
				position: entry.position,
				quality: whole(entry.quality) ?? 6,
			};
			for (const key of ["paint", "paintBlu"]) {
				const paint = whole(entry[key]);
				if (paint !== undefined && paint <= 0xff_ff_ff) {
					item[key] = paint;
				}
			}
			for (const key of [
				"style",
				"effect",
				"killstreak",
				"sheen",
				"renownSheen",
			]) {
				if (whole(entry[key]) !== undefined) {
					item[key] = entry[key];
				}
			}
			if (entry.australium === true) {
				item.australium = true;
			}
			const strange = cleanStrangeCounters(entry.strange);
			if (strange) {
				item.strange = strange;
			}
			if (typeof entry.customName === "string" && entry.customName.trim()) {
				item.customName = entry.customName.slice(0, 40);
			}
			items.push(item);
		}
		classes[classId] = items;
	}
	return {
		classes,
		fetchedAt: typeof value.fetchedAt === "string" ? value.fetchedAt : "",
		lastRun: value.lastRun,
		private: value.private === true,
		source: value.source === "game" ? "game" : "steam",
	};
}

export function expectSiteReadsAsSent(body: Record<string, unknown>) {
	const { asOf, ...rest } = body;
	expect(Number.isFinite(Date.parse(asOf as string))).toBe(true);
	expect(Number.isFinite(Date.parse(body.fetchedAt as string))).toBe(true);
	expect(typeof body.private).toBe("boolean");
	expect(["game", "steam"]).toContain(body.source as string);
	expect(siteReads(rest)).toEqual(
		rest as unknown as ReturnType<typeof siteReads>
	);
}

export function useLoadoutRoutes(): void {
	mockModules();
	beforeEach(async () => {
		await settleSteamReads();
		database.clear();
		authSession = null;
		sequence = 0;
		steam.calls = 0;
		steamReplies.clear();
		setClock(START);
		testEnv.STEAM_API_KEY = steamKey;
		forgetSteamLoadouts();
		globalThis.fetch = fakeSteam as typeof fetch;
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
			{ accountId: other.steamId, providerId: "steam", userId: other.id },
		]);
	});

	afterAll(async () => {
		await settleSteamReads();
		forgetSteamLoadouts();
		globalThis.fetch = realFetch;
		setSystemTime();
	});
}
