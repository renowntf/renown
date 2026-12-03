import { afterAll, beforeEach, expect, mock, setSystemTime } from "bun:test";
import { type BirthdayStatus } from "@renown/game-data";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { startingXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, birthdays and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

export const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
export const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;
const ORIGIN = "http://localhost:3000";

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
	STEAM_API_KEY: steamKey as string | undefined,
};
mockModules();

const { default: app } = await import("./index");
const { forgetSteamFriends } = await import("./steam-friends");
export const { readPublicBirthday } = await import("./birthday-store");

export const mercs = Array.from({ length: 11 }, (_, index) => ({
	id: `bday-merc-${index + 1}`,
	name: `Example Merc ${index + 1}`,
	steamId: `765611980000220${String(index + 1).padStart(2, "0")}`,
}));
export const host = mercs[0] as (typeof mercs)[number];

/** Everybody is everybody's Steam friend, except the last merc. */
export const STRANGER = mercs[10] as (typeof mercs)[number];
function friendsOf(steamId: string): string[] {
	if (steamId === STRANGER.steamId) {
		return [];
	}
	return mercs
		.filter((merc) => merc !== STRANGER && merc.steamId !== steamId)
		.map((merc) => merc.steamId);
}

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	if (url.searchParams.get("key") !== steamKey) {
		return Promise.resolve(new Response("Forbidden", { status: 403 }));
	}
	if (url.pathname.includes("GetFriendList")) {
		return Promise.resolve(
			Response.json({
				friendslist: {
					friends: friendsOf(url.searchParams.get("steamid") ?? "").map(
						(steamid) => ({ steamid })
					),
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

// The host's birthday is 14 March. Their week runs 13 to 20 March (UTC).
export const BIRTHDAY = { day: 14, month: 3 };
const BEFORE = Date.parse("2027-02-01T12:00:00.000Z");
export const ON_THE_DAY = Date.parse("2027-03-14T09:00:00.000Z");
let sequence = 0;

export function setClock(ms: number) {
	setSystemTime(new Date(ms));
}

export function signIn(merc: { id: string; name: string }) {
	authSession = { user: { id: merc.id, name: merc.name } };
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

export async function send(
	method: "POST" | "PUT",
	path: string,
	body: unknown = {}
): Promise<{ data: BirthdayStatus & { error?: string }; status: number }> {
	const response = await request(`/api/renown/birthday${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method,
	});
	return {
		data: (await response.json()) as BirthdayStatus & { error?: string },
		status: response.status,
	};
}

export async function status(): Promise<BirthdayStatus> {
	const response = await request("/api/renown/birthday");
	expect(response.status).toBe(200);
	return (await response.json()) as BirthdayStatus;
}

interface BirthdayNews {
	boostUntil: number;
	grants: { label: string; xp: number }[];
	partyGifts: string[];
	week: boolean;
}

export async function sync(
	steamId: string,
	options: { played?: boolean; serverId?: string } = {}
): Promise<BirthdayNews> {
	sequence += 1;
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			...(options.played
				? {
						run: {
							completed: false,
							ducksEarned: 0,
							durationSeconds: 900,
							missionId: "decoy-advanced",
							runId: `run-${sequence}`,
							stars: 0,
							wave: 3,
							waveStars: [],
						},
					}
				: {}),
			sequence,
			serverId: options.serverId ?? "teufort-01",
			stats: {},
			steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as {
		birthday?: BirthdayNews;
		error?: string;
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data.birthday as BirthdayNews;
}

export function rewards(steamId: string) {
	return database
		.documents("renown_reward_grants")
		.filter((grant) => grant.steamId === steamId);
}

export function refined(steamId: string): number {
	return rewards(steamId).reduce(
		(sum, grant) =>
			sum + (typeof grant.refined === "number" ? grant.refined : 0),
		0
	);
}

export async function setHostBirthday(show = true) {
	signIn(host);
	const saved = await send("PUT", "", { ...BIRTHDAY, show });
	expect(saved.status).toBe(200);
}

export function useBirthdayRoutes(): void {
	mockModules();
	beforeEach(() => {
		database.clear();
		authSession = null;
		sequence = 0;
		setClock(BEFORE);
		testEnv.STEAM_API_KEY = steamKey;
		forgetSteamFriends();
		globalThis.fetch = fakeSteam as typeof fetch;
		database.seed(
			"account",
			mercs.map((merc) => ({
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
