import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setSystemTime,
} from "bun:test";
import type { PartyStatus, PlaylistEntry } from "@renown/game-data";
import { PARTY_MAX_MEMBERS } from "@renown/game-data";

import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";
import {
	createRequests,
	createTestEnv,
	mockRouteModules,
	TEST_SYNC_TOKEN,
	type TestSession,
} from "./test-helpers/route-app";

// The app as the party route tests (party-routes, party-friends-routes,
// party-queue-routes, party-crew-routes) load it, with Steam answered by a
// fake. Example data only: the mercs, servers and Steam answers are made up.

export const database = createFakeMongoClient();
let authSession: TestSession | null = null;
export const syncToken = TEST_SYNC_TOKEN;
export const steamKey = "0123456789abcdef0123456789abcdef";
const realFetch = globalThis.fetch;
export const testEnv = createTestEnv({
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
export const { forgetSteamFriends } = await import("./steam-friends");
export const { MEMBER_AWAY_MS, MEMBER_GONE_MS } = await import("./party-rules");
export const { PREPARE_MS } = await import("./matchmaking");
export const { request } = createRequests(app);

export const AVATAR = "https://avatars.steamstatic.com/example_medium.jpg";
// One more than a full Big Squad party, so the last one finds it full.
export const mercs = Array.from(
	{ length: PARTY_MAX_MEMBERS + 2 },
	(_, index) => ({
		id: `merc-${index + 1}`,
		name: `Example Merc ${index + 1}`,
		steamId: `76561198${String(index + 1).padStart(9, "0")}`,
	})
);
export const [leader, second, third] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];
/** A Steam friend of the leader who never signed up for Renown. */
export const STRANGER_TO_RENOWN = "76561198000000091";
/** A Renown player who is nobody's Steam friend. */
export const NOT_A_FRIEND = mercs[7] as (typeof mercs)[number];

/** What the made-up Steam answers for the leader's friends list. */
let steamFriends: "private" | "down" | string[] = [];
export const steamCalls: string[] = [];

export function setSteamFriends(value: typeof steamFriends): void {
	steamFriends = value;
}

function fakeSteam(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	steamCalls.push(url.pathname);
	if (url.searchParams.get("key") !== steamKey) {
		return Promise.resolve(new Response("Forbidden", { status: 403 }));
	}
	if (url.pathname.includes("GetFriendList")) {
		if (steamFriends === "private") {
			return Promise.resolve(new Response("{}", { status: 401 }));
		}
		if (steamFriends === "down") {
			return Promise.resolve(new Response("oops", { status: 503 }));
		}
		return Promise.resolve(
			Response.json({
				friendslist: {
					friends: steamFriends.map((steamid) => ({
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
					avatarmedium:
						steamid === second.steamId ? AVATAR : "http://evil.example/a.png",
					gameid: steamid === second.steamId ? "440" : undefined,
					personaname: `Steam Name ${steamid.slice(-2)}`,
					personastate: steamid === STRANGER_TO_RENOWN ? 0 : 1,
					steamid,
				})),
			},
		})
	);
}

export function signIn(merc: (typeof mercs)[number], role?: "admin"): void {
	authSession = { user: { id: merc.id, image: AVATAR, name: merc.name, role } };
}

/** Signs any test user in, or out with null. */
export function setSession(value: TestSession | null): void {
	authSession = value;
}

export async function post(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus; error?: string; response: Response }> {
	const response = await request(`/api/renown/party${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	const data = (await response.json()) as PartyStatus & { error?: string };
	return { data, error: data.error, response };
}

export async function status(): Promise<PartyStatus> {
	const response = await request("/api/renown/party");
	expect(response.status).toBe(200);
	return (await response.json()) as PartyStatus;
}

/** These members ready up for the queue. Ends signed in as the leader. */
export async function readyUp(
	...members: (typeof mercs)[number][]
): Promise<void> {
	for (const member of members) {
		signIn(member);
		expect((await post("/ready", { ready: true })).response.status).toBe(200);
	}
	signIn(leader);
}

/**
 * The leader invites mercs, who accept and ready up. Ends signed in as the
 * leader.
 */
export async function partyUp(
	...others: (typeof mercs)[number][]
): Promise<string> {
	signIn(leader);
	const created = await post("/create");
	const code = created.data.party?.code ?? "";
	for (const other of others) {
		signIn(other);
		expect((await post("/join", { code })).response.status).toBe(200);
	}
	await readyUp(...others);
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

/** A server that runs the given entry of the schedule. */
export function serverOn(
	entry: PlaylistEntry,
	fields: FakeMongoDocument = {}
): FakeMongoDocument {
	return heartbeat({
		map: entry.mapId,
		missionId: (entry.popfile ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
		...fields,
	});
}

export async function missions(): Promise<PlaylistEntry[]> {
	const response = await request("/api/renown/playlists");
	const body = (await response.json()) as {
		playlists: {
			current: { entries: PlaylistEntry[] };
			playlist: { id: string };
		}[];
	};
	return (
		body.playlists.find((state) => state.playlist.id === "missions")?.current
			.entries ?? []
	);
}

/** What the game server is told when it asks what to run. */
export async function serverAsks(
	entry: PlaylistEntry | null,
	token: string | null = syncToken,
	playlistId = "missions"
): Promise<{
	inWindow: boolean;
	next: { mapId: string; popfile: string | null };
	switchPlaylist: string | null;
}> {
	const query = new URLSearchParams({ serverId: "teufort-01" });
	if (entry) {
		query.set("map", entry.mapId);
		query.set("popfile", entry.popfile ?? "");
	}
	const response = await request(
		`/api/renown/playlists/${playlistId}/server?${query}`,
		token ? { headers: { authorization: `Bearer ${token}` } } : undefined
	);
	expect(response.status).toBe(200);
	return (await response.json()) as never;
}

/** Each party test file calls this once: mocks, a fresh state per test. */
export function usePartyRoutes(): void {
	beforeAll(mockModules);
	beforeEach(() => {
		database.clear();
		authSession = null;
		setSystemTime();
		queueTuning.lobbyMs = 0;
		queueTuning.statusMs = 0;
		queueTuning.wakeAfterMs = 0;
		queueTuning.changesPerWindow = 1000;
		partyTuning.clearedMs = 0;
		partyTuning.invitesPerWindow = 1000;
		partyTuning.codesPerMinute = 1000;
		testEnv.RENOWN_PLAY = "open";
		testEnv.STEAM_API_KEY = steamKey;
		steamFriends = [second.steamId, third.steamId, STRANGER_TO_RENOWN];
		steamCalls.length = 0;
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
