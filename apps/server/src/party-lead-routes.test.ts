import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type { PartyStatus, PlaylistEntry } from "@renown/game-data";
import {
	HANDOVER_NOTICE_MS,
	LEADER_IDLE_MS,
	PARTY_MAX_WANTS,
} from "@renown/game-data";

import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";

// Who leads a party: suggestions to the leader and the handover of an idle
// leader. Example data only: the mercs and servers below are made up.

type AuthSession = {
	user: { id: string; image?: string | null; name: string };
};
type MiddlewareContext = { set(name: string, value: unknown): void };

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
const testEnv = {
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
	STEAM_API_KEY: undefined as string | undefined,
};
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

const { default: app } = await import("./index");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");

const mercs = [1, 2, 3].map((index) => ({
	id: `lead-merc-${index}`,
	name: `Example Merc ${index}`,
	steamId: `7656119800000${String(index).padStart(4, "0")}`,
}));
const [leader, second, third] = mercs as [
	(typeof mercs)[number],
	(typeof mercs)[number],
	(typeof mercs)[number],
];
type Merc = (typeof mercs)[number];

let clock = Date.parse("2026-12-01T04:00:00.000Z");

function advance(ms: number): void {
	clock += ms;
	setSystemTime(new Date(clock));
}

function signIn(merc: Merc): void {
	authSession = { user: { id: merc.id, image: null, name: merc.name } };
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

async function post(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus; error?: string; status: number }> {
	const response = await request(`/api/renown/party${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
	const data = (await response.json()) as PartyStatus & { error?: string };
	return { data, error: data.error, status: response.status };
}

/** The party as `merc`'s browser asks for it, idle or in use. */
async function look(merc: Merc, idle = false): Promise<PartyStatus> {
	signIn(merc);
	const response = await request(`/api/renown/party${idle ? "?idle=1" : ""}`);
	expect(response.status).toBe(200);
	return (await response.json()) as PartyStatus;
}

/** The leader makes a party and the others join it by code. */
async function partyUp(...others: Merc[]): Promise<void> {
	signIn(leader);
	const code = (await post("/create")).data.party?.code ?? "";
	for (const other of others) {
		signIn(other);
		expect((await post("/join", { code })).status).toBe(200);
		expect((await post("/ready", { ready: true })).status).toBe(200);
	}
}

async function missions(): Promise<PlaylistEntry[]> {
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

function leaderOf(status: PartyStatus): string | undefined {
	return status.party?.members.find((member) => member.leader)?.steamId;
}

function heartbeat(players: number): FakeMongoDocument {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_example",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players,
		playlistId: "missions",
		sequence: 1,
		serverId: "teufort-01",
		status: "live",
		syncedAt: new Date(clock),
	};
}

/**
 * Time passes in 30-second steps: the leader's browser asks while idle (or
 * not at all), the others while in use.
 */
async function wait(
	ms: number,
	leaderBrowser: "idle" | "closed",
	others: Merc[]
): Promise<void> {
	for (let passed = 0; passed < ms; passed += 30_000) {
		advance(30_000);
		if (leaderBrowser === "idle") {
			await look(leader, true);
		}
		for (const other of others) {
			await look(other);
		}
	}
}

beforeEach(() => {
	database.clear();
	authSession = null;
	clock = Date.parse("2026-12-01T04:00:00.000Z");
	setSystemTime(new Date(clock));
	queueTuning.lobbyMs = 0;
	queueTuning.statusMs = 0;
	queueTuning.changesPerWindow = 1000;
	partyTuning.clearedMs = 0;
	partyTuning.codesPerMinute = 1000;
	partyTuning.wantsPerMinute = 1000;
	testEnv.RENOWN_PLAY = "open";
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
	setSystemTime();
});

describe("Mission suggestions", () => {
	test("members suggest missions, take them back, and every member sees them", async () => {
		await partyUp(second, third);
		const entries = (await missions()).map((entry) => entry.id);
		const [first, other] = entries as [string, string];

		signIn(second);
		await post("/want", { entryId: first, want: true });
		signIn(third);
		const both = await post("/want", { entryId: first, want: true });
		await post("/want", { entryId: other, want: true });

		const seen = await look(leader);
		expect(
			seen.party?.members.map((member) => [member.steamId, member.wants])
		).toEqual([
			[leader.steamId, []],
			[second.steamId, [first]],
			[third.steamId, [first, other]],
		]);
		expect(both.data.party?.members[2]?.wants).toEqual([first]);

		// Asking twice keeps one; taking back removes it.
		signIn(third);
		await post("/want", { entryId: other, want: true });
		const back = await post("/want", { entryId: first, want: false });
		expect(back.data.party?.members[2]?.wants).toEqual([other]);
	});

	test("a member suggests a few at a time, missions in rotation only", async () => {
		await partyUp(second);
		const entries = (await missions()).map((entry) => entry.id);
		signIn(second);
		for (const entryId of entries.slice(0, PARTY_MAX_WANTS)) {
			expect((await post("/want", { entryId, want: true })).status).toBe(200);
		}
		const over = await post("/want", {
			entryId: entries[PARTY_MAX_WANTS],
			want: true,
		});
		expect(over.status).toBe(409);
		expect(over.error).toContain(`${PARTY_MAX_WANTS} missions at a time`);

		const gone = await post("/want", {
			entryId: "missions:mvm_not_in_rotation.pop",
			want: true,
		});
		expect(gone.status).toBe(404);
		expect(
			(await post("/want", { entryId: "../etc", want: true })).status
		).toBe(400);
		expect(
			(await post("/want", { entryId: entries[0], want: "yes" })).status
		).toBe(400);
	});

	test("the leader picks instead, and a player alone has nobody to ask", async () => {
		const [entryId] = (await missions()).map((entry) => entry.id);
		signIn(leader);
		expect((await post("/want", { entryId, want: true })).status).toBe(404);
		await post("/create");
		expect((await post("/want", { entryId, want: true })).status).toBe(409);

		await partyUp(second);
		signIn(leader);
		const own = await post("/want", { entryId, want: true });
		expect(own.status).toBe(409);
		expect(own.error).toBe("You lead the party. Pick the mission instead.");
	});

	test("a suggestion leaves the queue as it is", async () => {
		database.seed("renown_server_heartbeats", [heartbeat(4)]);
		await partyUp(second, third);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		const [entryId] = (await missions()).map((entry) => entry.id);
		signIn(second);
		const asked = await post("/want", { entryId, want: true });
		expect(asked.data.queue?.stage).toBe("searching");
		expect(database.documents("renown_queue_tickets")).toHaveLength(3);
	});
});

describe("Handing the lead on", () => {
	test("a leader idle for five minutes hands the lead to the member who is here", async () => {
		await partyUp(second, third);
		// The third merc's browser is closed: only the second one is here.
		await wait(LEADER_IDLE_MS - 30_000, "idle", [second]);
		expect(leaderOf(await look(second))).toBe(leader.steamId);

		await wait(60_000, "idle", [second]);
		const after = await look(second);
		expect(leaderOf(after)).toBe(second.steamId);
		expect(after.party?.handover).toMatchObject({
			from: { displayName: leader.name, steamId: leader.steamId },
			reason: "away",
			to: { displayName: second.name, steamId: second.steamId },
		});
		// The old leader is still in the party and is told too.
		const old = await look(leader, true);
		expect(old.party?.members.map((member) => member.steamId)).toContain(
			leader.steamId
		);
		expect(old.party?.handover?.reason).toBe("away");

		// The news goes after a while; the new leader stays.
		await wait(HANDOVER_NOTICE_MS, "idle", [second]);
		const later = await look(second);
		expect(later.party?.handover ?? null).toBeNull();
		expect(leaderOf(later)).toBe(second.steamId);
	});

	test("a leader who uses the site keeps the lead, and nobody here means no handover", async () => {
		await partyUp(second);
		for (let step = 0; step < 12; step += 1) {
			advance(30_000);
			await look(leader);
			await look(second);
		}
		expect(leaderOf(await look(second))).toBe(leader.steamId);

		// Both browsers open, nobody at the keys: the lead has nowhere to go.
		for (let step = 0; step < 14; step += 1) {
			advance(30_000);
			await look(leader, true);
			await look(second, true);
		}
		const idle = await look(leader, true);
		expect(idle.party?.members).toHaveLength(2);
		expect(leaderOf(idle)).toBe(leader.steamId);
	});

	test("an idle leader keeps the lead while the party is in the queue", async () => {
		await partyUp(second, third);
		database.seed("renown_server_heartbeats", [heartbeat(4)]);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		for (let step = 0; step < 12; step += 1) {
			advance(30_000);
			database.seed("renown_server_heartbeats", [heartbeat(4)]);
			await look(leader, true);
			await look(second);
			await look(third);
		}
		const queued = await look(second);
		expect(leaderOf(queued)).toBe(leader.steamId);
		expect(queued.queue?.stage).toBe("searching");
	});

	test("a leader who is gone does not keep a place in the queue", async () => {
		await partyUp(second, third);
		database.seed("renown_server_heartbeats", [heartbeat(4)]);
		signIn(leader);
		// Two slots are open: too few for the three of them.
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		await wait(LEADER_IDLE_MS + 30_000, "idle", [second, third]);

		// The leader closes the browser. Their ticket is passed over, and the
		// two who are here get the two slots.
		for (let step = 0; step < 6; step += 1) {
			await wait(30_000, "closed", [second, third]);
			database.seed("renown_server_heartbeats", [heartbeat(4)]);
		}
		expect((await look(second)).queue?.match?.serverId).toBe("teufort-01");
		expect((await look(third)).queue?.match?.serverId).toBe("teufort-01");
		const ticket = database
			.documents("renown_queue_tickets")
			.find((entry) => entry._id === leader.steamId);
		expect(ticket?.match ?? null).toBeNull();
	});

	test("an idle leader in a hidden tab keeps their place in the queue", async () => {
		await partyUp(second, third);
		database.seed("renown_server_heartbeats", [heartbeat(4)]);
		signIn(leader);
		expect((await post("/queue")).data.queue?.stage).toBe("searching");
		await wait(LEADER_IDLE_MS + 30_000, "idle", [second, third]);

		// A browser lets a tab hidden for a while ask once a minute, and a
		// ticket is passed over 30 seconds after the last ask.
		for (let step = 1; step <= 16; step += 1) {
			advance(15_000);
			database.seed("renown_server_heartbeats", [heartbeat(4)]);
			if (step % 4 === 0) {
				await look(leader, true);
			}
			// Without the leader the other two would get the two slots.
			expect((await look(second)).queue?.stage).toBe("searching");
			expect((await look(third)).queue?.stage).toBe("searching");
		}
		expect(leaderOf(await look(second))).toBe(leader.steamId);
	});

	test("a promotion and a leader who leaves are news for the party too", async () => {
		await partyUp(second, third);
		signIn(leader);
		const promoted = await post("/promote", { steamId: second.steamId });
		expect(promoted.data.party?.handover).toMatchObject({
			from: { steamId: leader.steamId },
			reason: "promoted",
			to: { steamId: second.steamId },
		});

		signIn(second);
		await post("/leave");
		const left = await look(third);
		expect(leaderOf(left)).toBe(leader.steamId);
		expect(left.party?.handover).toMatchObject({
			from: { displayName: second.name, steamId: second.steamId },
			reason: "left",
			to: { steamId: leader.steamId },
		});
	});
});
