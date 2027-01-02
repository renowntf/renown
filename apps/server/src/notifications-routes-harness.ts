import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import {
	getCasualProgression,
	type NotificationsAnswer,
} from "@renown/game-data";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";

// Example data only: the mercs, servers, Steam answers and dates below are
// made up.

interface AuthSession {
	user: {
		id: string;
		image?: string | null;
		name: string;
		role?: "admin" | "member";
	};
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token, server ids and Steam key as the other route tests: the
// game server list is read once per process, whichever test file loads the
// app first.
export const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;

process.env.NODE_ENV = "production";

/** When set, every read or write of player notifications fails. */
let notificationsDown = false;

export function setNotificationsDown(value: boolean): void {
	notificationsDown = value;
}

function notifications() {
	const collection = database.collection("renown_notifications");
	const guard = <A extends unknown[], R>(run: (...args: A) => R) => {
		return (...args: A): R => {
			if (notificationsDown) {
				throw new Error("Example outage");
			}
			return run(...args);
		};
	};
	return {
		...collection,
		countDocuments: guard(collection.countDocuments),
		find: guard(collection.find),
		updateOne: guard(collection.updateOne),
	};
}

export const testEnv = {
	ALCHEMY_API_KEY: undefined as string | undefined,
	ALCHEMY_API_URL: undefined as string | undefined,
	BETTER_AUTH_SECRET: "example-secret-0123456789-0123456789",
	BETTER_AUTH_URL: "http://renown.test",
	CORS_ORIGIN: "http://localhost:3000",
	EMAIL_ENABLED: undefined as string | undefined,
	EMAIL_FROM: undefined as string | undefined,
	EMAIL_REPLY_TO: undefined as string | undefined,
	RENOWN_FLEET: "off",
	RENOWN_FLEET_DAILY_WAKES: 60,
	RENOWN_FLEET_SERVERS: undefined as string | undefined,
	RENOWN_PLAY: "open" as "closed" | "open",
	RENOWN_SYNC_SERVER_ID: "teufort-01",
	RENOWN_SYNC_SERVER_IDS: "expeditions-01",
	RENOWN_SYNC_TOKEN: syncToken,
	RENOWN_WEB_SPELL_PURCHASES: "off",
	RENOWN_WEB_URL: "http://localhost:3000",
	STEAM_API_KEY: steamKey as string | undefined,
	USESEND_API_KEY: undefined as string | undefined,
	USESEND_URL: undefined as string | undefined,
	VAPID_PRIVATE_KEY: undefined as string | undefined,
	VAPID_PUBLIC_KEY: undefined as string | undefined,
	VAPID_SUBJECT: undefined as string | undefined,
	WEB_PUSH_ENABLED: undefined as string | undefined,
};

function mockModules(): void {
	mock.module("@renown/db", () => ({
		client: {
			collection: (name: string) =>
				name === "renown_notifications"
					? notifications()
					: database.collection(name),
		},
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
mockModules();

const { default: app } = await import("./index");
const { forgetGameAnnouncements } = await import("./announcement-store");
const { forgetSteamFriends } = await import("./steam-friends");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");
export const store = await import("./notification-store");
export const producers = await import("./notification-producers");

export const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;

export function now(): Date {
	return new Date(clock);
}

/** Moves the API's clock on. */
export function advance(ms: number): void {
	clock += ms;
	setSystemTime(new Date(clock));
}

export const ada = {
	id: "bell-merc-1",
	name: "Example Saxton",
	steamId: "76561198000007001",
};
export const ben = {
	id: "bell-merc-2",
	name: "Example Gray",
	steamId: "76561198000007002",
};
export const cal = {
	id: "bell-merc-3",
	name: "Example Pauling",
	steamId: "76561198000007003",
};
export const admin = {
	id: "bell-admin",
	name: "Example Admin",
	steamId: "76561198000007099",
};

export function signIn(
	merc: { id: string; name: string } | null,
	role?: "admin" | "member"
): void {
	authSession = merc
		? { user: { id: merc.id, image: null, name: merc.name, role } }
		: null;
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

export async function send(
	method: "DELETE" | "PATCH" | "POST",
	path: string,
	body?: unknown
): Promise<{ data: Record<string, unknown>; status: number }> {
	const response = await request(path, {
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
		headers: { "content-type": "application/json" },
		method,
	});
	return {
		data: (await response.json()) as Record<string, unknown>,
		status: response.status,
	};
}

export async function bell(query = ""): Promise<NotificationsAnswer> {
	const response = await request(`/api/renown/notifications${query}`);
	expect(response.status).toBe(200);
	return (await response.json()) as NotificationsAnswer;
}

let sequence = 0;

/** A game server's sync for a merc at career XP 0, as the plugin sends it. */
export async function sync(
	steamId: string,
	fields: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
	const level = getCasualProgression(0);
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId,
			syncedAt: now().toISOString(),
			xp: {
				career: 0,
				careerGrade: level.grade,
				careerLevel: level.level,
				careerRank: level.rank,
				careerTier: level.tier,
				careerXpForLevel: level.xpForLevel,
				careerXpToNext: level.xpToNext,
				season: 0,
				seasonGrade: level.grade,
				seasonLevel: level.level,
				seasonPassLevel: level.level,
				seasonTier: level.tier,
				seasonXpForLevel: level.xpForLevel,
				seasonXpToNext: level.xpToNext,
				spellShards: 0,
				teamSupport: 0,
				weeklyBoostBank: 100_000,
				weeklyBoostConsumed: 0,
				weeklyBoostUnlocked: false,
				weeklyDailyStreak: 0,
				weeklyDailyStreakGoal: 3,
			},
			...fields,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const answer = (await response.json()) as Record<string, unknown>;
	expect(answer.error).toBeUndefined();
	expect(response.status).toBe(202);
	return answer;
}

/** A Steam where everyone is everyone's friend. */
function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	if (url.pathname.includes("GetFriendList")) {
		return Promise.resolve(
			Response.json({
				friendslist: {
					friends: [ada, ben, cal].map((merc) => ({
						friend_since: 1,
						relationship: "friend",
						steamid: merc.steamId,
					})),
				},
			})
		);
	}
	const ids = (url.searchParams.get("steamids") ?? "").split(",");
	return Promise.resolve(
		Response.json({
			response: {
				players: ids.map((steamid) => ({
					personaname: `Steam Name ${steamid.slice(-2)}`,
					personastate: 1,
					steamid,
				})),
			},
		})
	);
}

/** A `Db` over the fake, with the same outage switch as the app's. */
export function db(): never {
	return {
		collection: (name: string) =>
			name === "renown_notifications"
				? notifications()
				: database.collection(name),
	} as never;
}

/** Notifies with the store's own function, as a feature does. */
export function notify(
	steamId: string,
	input: Parameters<typeof store.notifyDb>[2]
): Promise<boolean> {
	return store.notifyDb(db(), steamId, input, now());
}

export function useNotificationRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		notificationsDown = false;
		sequence = 0;
		clock = START;
		setSystemTime(new Date(clock));
		forgetGameAnnouncements();
		forgetSteamFriends();
		globalThis.fetch = fakeSteam as typeof fetch;
		testEnv.RENOWN_PLAY = "open";
		testEnv.EMAIL_ENABLED = undefined;
		testEnv.EMAIL_FROM = undefined;
		testEnv.STEAM_API_KEY = steamKey;
		testEnv.USESEND_API_KEY = undefined;
		testEnv.WEB_PUSH_ENABLED = undefined;
		queueTuning.lobbyMs = 0;
		queueTuning.statusMs = 0;
		queueTuning.wakeAfterMs = 0;
		queueTuning.changesPerWindow = 1000;
		partyTuning.clearedMs = 0;
		partyTuning.invitesPerWindow = 1000;
		partyTuning.codesPerMinute = 1000;
		database.seed(
			"account",
			[ada, ben, cal, admin].map((merc) => ({
				accountId: merc.steamId,
				providerId: "steam",
				userId: merc.id,
			}))
		);
	});

	afterAll(() => {
		globalThis.fetch = realFetch;
		setSystemTime();
	});
}
