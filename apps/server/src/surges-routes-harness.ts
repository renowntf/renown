import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers and dates below are made up.

interface AuthSession {
	user: { id: string; name: string; role?: "admin" | "member" };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
let authSession: AuthSession | null = null;

// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = "renown-test-sync-token-012345678901234567890123";
export const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

function mockModules(): void {
	mock.module("@renown/db", () => ({
		client: { collection: (name: string) => database.collection(name) },
	}));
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
}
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
mockModules();

const { default: app } = await import("./index");

export const merc = {
	id: "surge-merc-1",
	name: "Example Merc",
	steamId: "76561198000044001",
};
export const admin = {
	id: "surge-admin-1",
	name: "Example Admin",
	steamId: "76561198000044099",
};

export const MINUTE = 60_000;
export const DAY = 86_400_000;
/** A made-up Wednesday, midnight UTC. */
export const DAY_START = Date.parse("2027-03-03T00:00:00.000Z");
let sequence = 0;

export function setClock(ms: number): void {
	setSystemTime(new Date(ms));
}

export function signIn(who: "admin" | "merc" | null): void {
	authSession =
		who === "admin"
			? { user: { id: admin.id, name: admin.name, role: "admin" } }
			: who === "merc"
				? { user: { id: merc.id, name: merc.name, role: "member" } }
				: null;
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

export async function json(
	path: string,
	method: string,
	body?: unknown
): Promise<Response> {
	return await request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method,
	});
}

export async function serverPoll(serverId = "teufort-01"): Promise<Response> {
	return await request(`/api/renown/surges/server?serverId=${serverId}`, {
		headers: { authorization: `Bearer ${syncToken}` },
	});
}

export interface SurgeSyncAnswer {
	birthday: { grants: { label: string; xp: number }[] };
	surges: {
		dropped: { id: string; reason: string }[];
		paid: { id: string; xp: number }[];
	} | null;
}

export type Claim = NonNullable<RenownSyncPayload["surges"]>[number];

/** A sync for the merc, with surge reports or none (an older plugin). */
export async function sync(
	surges: Claim[] | undefined,
	options: {
		mode?: "expedition" | "rift";
		playlistId?: string;
		run?: RenownSyncPayload["run"];
		serverId?: string;
	} = {}
): Promise<SurgeSyncAnswer> {
	sequence += 1;
	const mode = options.mode ?? "rift";
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: mode === "expedition" ? "mvm_mannworks" : "mvm_decoy",
			mode,
			...(options.playlistId ? { playlistId: options.playlistId } : {}),
			...(options.run ? { run: options.run } : {}),
			sequence,
			serverId: options.serverId ?? "teufort-01",
			stats: {},
			steamId: merc.steamId,
			...(surges ? { surges } : {}),
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as SurgeSyncAnswer & { error?: string };
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data;
}

/** Live game servers with this many mercs, as their heartbeats left them. */
export function seedHeartbeats(players: number[]): void {
	database.clear("renown_server_heartbeats");
	database.seed(
		"renown_server_heartbeats",
		players.map((count, index) => ({
			players: count,
			serverId: `server-${index}`,
			syncedAt: new Date(),
		}))
	);
}

export function useSurgeRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		sequence = 0;
		setClock(DAY_START);
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
			{ accountId: admin.steamId, providerId: "steam", userId: admin.id },
		]);
	});
	afterAll(() => {
		setSystemTime();
	});
}
