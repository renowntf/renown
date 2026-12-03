import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import {
	type MatchSquadMerc,
	type PartyStatus,
	parseMatchSquad,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// The app as the squad route tests (squad-routes, squad-class-routes) load
// it, with a made-up Steam behind fetch and a clock moved a minute on for
// every sync. Example data only: the mercs, servers, runs and Steam answers
// below are made up.

const database = createFakeMongoClient();
let authSession: TestSession | null = null;
const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;
const testEnv = createTestEnv({
	STEAM_API_KEY: steamKey as string | undefined,
});

function mockModules(): void {
	mockRouteModules({
		collection: (name) => database.collection(name),
		env: testEnv,
		session: () => authSession,
	});
}
mockModules();

const { default: app } = await import("./index");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");
const { forgetSteamFriends } = await import("./steam-friends");
export const { request } = createRequests(app);

export const AVATAR = "https://avatars.steamstatic.com/example_medium.jpg";
const START = Date.UTC(2026, 10, 30, 8, 0, 0);
const mercs = Array.from({ length: 4 }, (_, index) => ({
	id: `merc-${index + 1}`,
	name: `Example Merc ${index + 1}`,
	steamId: `7656119800000700${index + 1}`,
}));
export type Merc = (typeof mercs)[number];
export const [ada, ben, cy, dee] = mercs as [Merc, Merc, Merc, Merc];

/** The API's clock. */
export let clock = START;
const sequences = new Map<string, number>();
/** False while the made-up Steam is down. */
let steamUp = true;

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	if (!steamUp) {
		return Promise.resolve(new Response("oops", { status: 503 }));
	}
	const ids = (url.searchParams.get("steamids") ?? "").split(",");
	return Promise.resolve(
		Response.json({
			response: {
				players: ids.map((steamid) => ({
					// Only a picture from Steam's own hosts is passed on.
					avatarmedium:
						steamid === ben.steamId ? AVATAR : "http://evil.example/a.png",
					personaname: `Steam Name ${steamid.slice(-2)}`,
					personastate: 1,
					steamid,
				})),
			},
		})
	);
}

/** Takes the made-up Steam down, or brings it back. */
export function setSteamUp(up: boolean): void {
	steamUp = up;
}

/** Moves the API's clock on a minute. */
export function tick(): void {
	clock += 60_000;
	setSystemTime(new Date(clock));
}

export function signIn(merc: Merc): void {
	authSession = { user: { id: merc.id, image: AVATAR, name: merc.name } };
}

export async function post(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus; response: Response }> {
	const response = await request(`/api/renown/party${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	return { data: (await response.json()) as PartyStatus, response };
}

export async function status(): Promise<PartyStatus> {
	const response = await request("/api/renown/party");
	expect(response.status).toBe(200);
	return (await response.json()) as PartyStatus;
}

/** One merc's part of a run, as the plugin's sync has it. */
export function runOf(
	runId: string,
	part: Partial<NonNullable<RenownSyncPayload["run"]>> = {}
): NonNullable<RenownSyncPayload["run"]> {
	return {
		completed: false,
		ducksEarned: 0,
		durationSeconds: 600,
		missionId: "mvm_decoy_advanced",
		runId,
		stars: 0,
		wave: 3,
		waveStars: [],
		...part,
	};
}

/** A game server syncs one merc. The clock moves on a minute each time. */
export async function sync(
	merc: Merc,
	fields: Partial<RenownSyncPayload> = {},
	at?: number
): Promise<Response> {
	const serverId = fields.serverId ?? "teufort-01";
	const key = `${serverId}:${merc.steamId}`;
	const sequence = (sequences.get(key) ?? 0) + 1;
	sequences.set(key, sequence);
	tick();
	return await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			sequence,
			serverId,
			stats: {},
			steamId: merc.steamId,
			syncedAt: new Date(at ?? clock).toISOString(),
			xp: startingXp(),
			...fields,
		}),
		headers: {
			authorization: `Bearer ${TEST_SYNC_TOKEN}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

export async function squadOf(runId: string): Promise<MatchSquadMerc[]> {
	const response = await request(`/api/renown/match?runId=${runId}`);
	expect(response.status).toBe(200);
	const answer = (await response.json()) as { squad?: unknown };
	// The answer is what the site's own parser accepts, unchanged.
	const squad = parseMatchSquad(answer.squad);
	expect(squad).toEqual(answer.squad as MatchSquadMerc[]);
	return squad;
}

/** Each squad test file calls this once: mocks, a fresh state per test. */
export function useSquadRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		clock = START;
		sequences.clear();
		steamUp = true;
		setSystemTime(new Date(clock));
		queueTuning.lobbyMs = 0;
		queueTuning.statusMs = 0;
		queueTuning.wakeAfterMs = 0;
		queueTuning.changesPerWindow = 1000;
		partyTuning.clearedMs = 0;
		partyTuning.invitesPerWindow = 1000;
		partyTuning.codesPerMinute = 1000;
		testEnv.RENOWN_PLAY = "open";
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
