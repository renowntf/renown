import { expect, mock, setSystemTime } from "bun:test";
import type { PartyStatus } from "@renown/game-data";
import { Hono } from "hono";

import type { AppEnv } from "./http";
import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";

// The API of parties, the queue and matchmaking settings for route tests, on
// the fake database, with a made-up Steam for friends lists. It stands up the
// routes those tests need, not the whole app. Example data only: the mercs,
// servers and numbers are made up.

type AuthSession = {
	user: { id: string; image?: string | null; name: string };
};
type MiddlewareContext = { set(name: string, value: unknown): void };

/**
 * One state for the whole test process. Bun may load this module again for a
 * second test file while the API's services, built once, keep the mocks of
 * the first: both copies must read and write the same database and session.
 */
const shared = globalThis as typeof globalThis & {
	partyTestState?: {
		database: ReturnType<typeof createFakeMongoClient>;
		session: AuthSession | null;
	};
};
shared.partyTestState ??= { database: createFakeMongoClient(), session: null };
const state = shared.partyTestState;
export const database = state.database;
export const syncToken = "renown-test-sync-token-012345678901234567890123";
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;

process.env.NODE_ENV = "production";

export const testEnv = {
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
	STEAM_API_KEY: steamKey as string | undefined,
};

/**
 * The mocks of the database, settings, sign-in and logs. Other route test
 * files mock the same modules for themselves, so each test puts these back
 * (resetPartyTest) before it asks the API anything.
 */
function mockModules(): void {
	mock.module("@renown/db", () => ({
		client: { collection: (name: string) => database.collection(name) },
	}));
	mock.module("@renown/env/server", () => ({ env: testEnv }));
	mock.module("@renown/auth", () => ({
		auth: {
			api: { getSession: async () => state.session },
			handler: async () => new Response("Not implemented", { status: 501 }),
		},
	}));
	mock.module("evlog", () => ({ initLogger: () => undefined }));
	mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));
}
mockModules();

const { registerGameServerRoutes } = await import("./routes/game-server");
const { registerMatchmakingSettingsRoutes, clearMatchmakingSettingsLimiter } =
	await import("./routes/matchmaking-settings");
const { registerPartyRoutes } = await import("./routes/party");
const { registerPostMatchRoutes } = await import("./routes/post-match");
const { registerQueueRoutes } = await import("./routes/queue");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");
const { forgetSteamFriends } = await import("./steam-friends");

const app = new Hono<AppEnv>();
app.use("*", async (context, next) => {
	(context as unknown as MiddlewareContext).set("log", {});
	await next();
});
registerQueueRoutes(app);
registerPartyRoutes(app);
registerMatchmakingSettingsRoutes(app);
registerGameServerRoutes(app);
registerPostMatchRoutes(app);

export const mercs = Array.from({ length: 4 }, (_, index) => ({
	id: `merc-${index + 1}`,
	name: `Example Merc ${index + 1}`,
	steamId: `76561198${String(index + 1).padStart(9, "0")}`,
}));
export type Merc = (typeof mercs)[number];

/** The Steam friends every merc has in the made-up Steam. */
export const steam = { friends: [] as string[] };

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	if (url.pathname.includes("GetFriendList")) {
		return Promise.resolve(
			Response.json({
				friendslist: {
					friends: steam.friends.map((steamid) => ({
						friend_since: 1,
						relationship: "friend",
						steamid,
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

export function signIn(merc: Merc): void {
	state.session = { user: { id: merc.id, image: null, name: merc.name } };
}

export async function request(
	path: string,
	init?: RequestInit
): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

/** A JSON body sent with a method. */
export function send(path: string, method: string, body: unknown) {
	return request(path, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method,
	});
}

export async function post(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus & { error?: string }; response: Response }> {
	const response = await send(`/api/renown/party${path}`, "POST", body);
	return {
		data: (await response.json()) as PartyStatus & { error?: string },
		response,
	};
}

export async function status(): Promise<PartyStatus> {
	const response = await request("/api/renown/party");
	expect(response.status).toBe(200);
	return (await response.json()) as PartyStatus;
}

/**
 * The first merc makes a party the others join by code, ready for the queue.
 * Ends signed in as the leader.
 */
export async function partyUp(
	leader: Merc,
	...others: Merc[]
): Promise<string> {
	signIn(leader);
	const code = (await post("/create")).data.party?.code ?? "";
	for (const other of others) {
		signIn(other);
		expect((await post("/join", { code })).response.status).toBe(200);
		expect((await post("/ready", { ready: true })).response.status).toBe(200);
	}
	signIn(leader);
	return code;
}

export function heartbeat(fields: FakeMongoDocument = {}): FakeMongoDocument {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_example",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 0,
		playlistId: "missions",
		sequence: 1,
		serverId: "teufort-01",
		status: "live",
		syncedAt: new Date(),
		...fields,
	};
}

/**
 * A clean start for each test. Each test file registers it with its own
 * beforeEach: a hook in this shared module would hold for the first file only.
 */
let shift = 0;

export function resetPartyTest(): void {
	mockModules();
	database.clear();
	state.session = null;
	// Each test an hour later: the API's in-memory limits (one ping report
	// per 10 seconds, one settings save a second) start fresh.
	shift += 3_600_000;
	setSystemTime();
	setSystemTime(new Date(Date.now() + shift));
	queueTuning.lobbyMs = 0;
	queueTuning.statusMs = 0;
	queueTuning.wakeAfterMs = 0;
	queueTuning.changesPerWindow = 1000;
	partyTuning.clearedMs = 0;
	partyTuning.invitesPerWindow = 1000;
	testEnv.RENOWN_PLAY = "open";
	steam.friends = mercs.map((merc) => merc.steamId);
	forgetSteamFriends();
	clearMatchmakingSettingsLimiter();
	globalThis.fetch = fakeSteam as typeof fetch;
	database.seed(
		"account",
		mercs.map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		}))
	);
}

/** Puts the real fetch and clock back after a test file. */
export function restorePartyTest(): void {
	globalThis.fetch = realFetch;
	setSystemTime();
}
