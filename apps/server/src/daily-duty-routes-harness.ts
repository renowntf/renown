import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import { type DailyDuty } from "@renown/game-data";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { startingXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
export let authSession: AuthSession | null = null;

export function setAuthSession(value: typeof authSession): void {
	authSession = value;
}
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";
export const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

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
export const { dutyAsOf } = await import("./daily-duty-store");

export const merc = {
	id: "duty-merc-1",
	name: "Example Merc",
	steamId: "76561198000033001",
};

export const DAY = 86_400_000;
// Midday UTC on a made-up first day of duty.
export const START = Date.parse("2027-04-01T12:00:00.000Z");
export let clock = START;
let sequence = 0;

export function setClock(ms: number) {
	clock = ms;
	setSystemTime(new Date(ms));
}

export function nextDay(days = 1) {
	setClock(clock + days * DAY);
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

export async function card(): Promise<DailyDuty> {
	const response = await request("/api/renown/daily-duty");
	expect(response.status).toBe(200);
	return (await response.json()) as DailyDuty;
}

export async function punch(): Promise<DailyDuty> {
	const response = await request("/api/renown/daily-duty", {
		headers: { origin: ORIGIN },
		method: "POST",
	});
	expect(response.status).toBe(200);
	return (await response.json()) as DailyDuty;
}

interface SyncAnswer {
	birthday: { grants: { label: string; xp: number }[] };
	dailyDuty: {
		boostUntil: number;
		punched: { day: number; reward: string | null } | null;
	};
}

export async function sync(
	run: "none" | "no-wave" | "wave",
	plugin: Record<string, string> = {}
): Promise<SyncAnswer> {
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			...(run === "none"
				? {}
				: {
						run: {
							completed: false,
							ducksEarned: 0,
							durationSeconds: 300,
							missionId: "decoy-advanced",
							runId: `duty-run-${sequence}`,
							stars: 0,
							wave: 1,
							waveStars: run === "wave" ? [3] : [],
						},
					}),
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
			...plugin,
		},
		method: "POST",
	});
	const data = (await response.json()) as SyncAnswer & { error?: string };
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data;
}

/** Punches `days` days in a row on the site, starting today. */
export async function punchDays(days: number): Promise<DailyDuty> {
	let last = await punch();
	for (let day = 1; day < days; day++) {
		nextDay();
		last = await punch();
	}
	return last;
}

export function useDailyDutyRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		sequence = 0;
		setClock(START);
		database.seed("account", [
			{ accountId: merc.steamId, providerId: "steam", userId: merc.id },
		]);
	});

	afterAll(() => {
		setSystemTime();
	});
}

interface BannerAnswer {
	dailyDuty: SyncAnswer["dailyDuty"] & { banner: boolean };
}

/** A sync for any merc, with a run on a given server. */
export async function syncFor(
	steamId: string,
	runId: string,
	serverId = "teufort-01",
	plugin: Record<string, string> = {}
): Promise<BannerAnswer> {
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			run: {
				completed: false,
				ducksEarned: 0,
				durationSeconds: 60,
				missionId: "decoy-advanced",
				runId,
				stars: 0,
				wave: 1,
				waveStars: [],
			},
			sequence,
			serverId,
			stats: {},
			steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
			...plugin,
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
	return (await response.json()) as BannerAnswer;
}
