import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type { PartyStatus } from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import {
	createFakeMongoClient,
	type FakeMongoDocument,
} from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// Short-handed runs (game-data short-handed.ts): the heartbeat's run fields,
// leaver reports and the queue cooldown, backfill through the party queue,
// and the run flag. Example data only: the mercs and servers are made up.

type AuthSession = {
	user: { id: string; name: string; role?: "admin" | "member" };
};

type MiddlewareContext = {
	set(name: string, value: unknown): void;
};

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads the app first.
const syncToken = "renown-test-sync-token-012345678901234567890123";
const ORIGIN = "http://localhost:3000";

process.env.NODE_ENV = "production";

mock.module("@renown/db", () => ({
	client: { collection: (name: string) => database.collection(name) },
}));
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

const { default: app } = await import("./index");
const { queueTuning } = await import("./services/queue");
const { partyTuning } = await import("./services/party");

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const MIN = 60_000;
const MERC = {
	id: "merc-sh-1",
	name: "Example Merc",
	steamId: "76561198000520001",
};
const FRIEND = {
	id: "merc-sh-2",
	name: "Example Friend",
	steamId: "76561198000520002",
};
const ADMIN = {
	id: "merc-sh-9",
	name: "Example Admin",
	steamId: "76561198000520009",
};
let sequence = 0;

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	setSystemTime(new Date(NOW));
	queueTuning.lobbyMs = 0;
	queueTuning.statusMs = 0;
	queueTuning.wakeAfterMs = 0;
	queueTuning.changesPerWindow = 1000;
	partyTuning.clearedMs = 0;
	partyTuning.invitesPerWindow = 1000;
	partyTuning.codesPerMinute = 1000;
	// Queue penalties are off by default (#84); leavers are about them.
	database.seed("renown_game_config", [
		{ _id: "current", tunables: { party: { queuePenalties: true } } },
	]);
	database.seed(
		"account",
		[MERC, FRIEND, ADMIN].map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		}))
	);
});

afterAll(() => {
	setSystemTime();
});

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

function gameServerPost(path: string, body: unknown): Promise<Response> {
	return request(path, {
		body: JSON.stringify(body),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

function signIn(merc: typeof MERC, role?: "admin"): void {
	authSession = { user: { id: merc.id, name: merc.name, role } };
}

async function party(
	path: string,
	body: unknown = {}
): Promise<{ data: PartyStatus & { error?: string }; status: number }> {
	const response = await request(`/api/renown/party${path}`, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method: "POST",
	});
	return {
		data: (await response.json()) as PartyStatus & { error?: string },
		status: response.status,
	};
}

function heartbeat(fields: Record<string, unknown> = {}) {
	sequence += 1;
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_decoy",
		maxPlayers: 6,
		missionId: "",
		mode: "rift",
		players: 5,
		playlistId: "missions",
		sequence,
		serverId: "teufort-01",
		status: "live",
		syncedAt: new Date().toISOString(),
		...fields,
	};
}

function storedHeartbeat(fields: FakeMongoDocument = {}): FakeMongoDocument {
	return {
		connectAddress: "203.0.113.5:27015",
		label: "Example Missions",
		map: "mvm_decoy",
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

function leave(
	steamId: string,
	runId: string,
	reason: "left" | "afk" | "crash" | "back" = "left"
) {
	return gameServerPost("/api/renown/server-leaver", {
		reason,
		runId,
		serverId: "teufort-01",
		steamId,
	});
}

describe("heartbeat: a run in progress", () => {
	test("stores the run fields and its open RED seat", async () => {
		const response = await gameServerPost(
			"/api/renown/server-heartbeat",
			heartbeat({ openRedSlots: 1, runInProgress: true, wave: 3, waves: 7 })
		);
		expect(response.status).toBe(202);
		expect(database.documents("renown_server_heartbeats")[0]).toMatchObject({
			openRedSlots: 1,
			runInProgress: true,
			wave: 3,
			waves: 7,
		});
	});

	test("an older plugin's heartbeat is still accepted and counts as no run", async () => {
		await gameServerPost(
			"/api/renown/server-heartbeat",
			heartbeat({ openRedSlots: 1, runInProgress: true, wave: 3, waves: 7 })
		);
		const old = await gameServerPost(
			"/api/renown/server-heartbeat",
			heartbeat()
		);
		expect(old.status).toBe(202);
		expect(database.documents("renown_server_heartbeats")[0]).toMatchObject({
			openRedSlots: 0,
			runInProgress: false,
			wave: null,
			waves: null,
		});
	});

	test("a run set up at map start but at wave 0 is not in progress", async () => {
		const response = await gameServerPost(
			"/api/renown/server-heartbeat",
			heartbeat({ openRedSlots: 1, runInProgress: true, wave: 0, waves: 0 })
		);
		expect(response.status).toBe(202);
		expect(database.documents("renown_server_heartbeats")[0]).toMatchObject({
			openRedSlots: 0,
			runInProgress: false,
			wave: null,
			waves: null,
		});
	});

	test("refuses a malformed run field", async () => {
		const bad = await gameServerPost(
			"/api/renown/server-heartbeat",
			heartbeat({ openRedSlots: 11, runInProgress: true })
		);
		expect(bad.status).toBe(403);
	});
});

describe("leavers", () => {
	test("needs the sync token and a known server", async () => {
		const noToken = await request("/api/renown/server-leaver", {
			body: JSON.stringify({
				reason: "left",
				runId: "run-1",
				serverId: "teufort-01",
				steamId: MERC.steamId,
			}),
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		// The same answer as a missing token setup (http.ts requireGameServer).
		expect(noToken.status).toBe(503);
		const unknown = await gameServerPost("/api/renown/server-leaver", {
			reason: "left",
			runId: "run-1",
			serverId: "nowhere-01",
			steamId: MERC.steamId,
		});
		expect(unknown.status).toBe(403);
	});

	test("one run counts once, AFK moves count the same", async () => {
		const first = await leave(MERC.steamId, "run-1");
		expect(await first.json()).toMatchObject({
			cooldownUntil: null,
			counted: true,
			runsLeft: 1,
		});
		const again = await leave(MERC.steamId, "run-1", "afk");
		expect(await again.json()).toMatchObject({ counted: false, runsLeft: 1 });
		const afk = await leave(MERC.steamId, "run-2", "afk");
		// The second offence in a day closes the queue for 5 minutes
		// (game-data conduct.ts).
		expect(await afk.json()).toMatchObject({
			cooldownUntil: new Date(NOW + 5 * MIN).toISOString(),
			counted: true,
			runsLeft: 2,
		});
	});

	test("a crash costs nothing", async () => {
		const crash = await leave(MERC.steamId, "run-1", "crash");
		expect(await crash.json()).toMatchObject({
			cooldownUntil: null,
			counted: false,
			runsLeft: 0,
		});
	});

	test("a merc back in the run they left gets the leave taken back", async () => {
		await leave(MERC.steamId, "run-1");
		const second = await leave(MERC.steamId, "run-2");
		expect(await second.json()).toMatchObject({
			cooldownUntil: new Date(NOW + 5 * MIN).toISOString(),
			runsLeft: 2,
		});
		const back = await leave(MERC.steamId, "run-2", "back");
		expect(await back.json()).toMatchObject({
			cooldownUntil: null,
			counted: false,
			forgiven: true,
			runsLeft: 1,
		});
		// Nothing left to take back: the answer says so and changes nothing.
		const again = await leave(MERC.steamId, "run-2", "back");
		expect(await again.json()).toMatchObject({ forgiven: false, runsLeft: 1 });
	});

	test("the third leave in 24 hours closes the queue for 15 minutes", async () => {
		await leave(MERC.steamId, "run-1");
		setSystemTime(new Date(NOW + 60 * MIN));
		await leave(MERC.steamId, "run-2");
		setSystemTime(new Date(NOW + 120 * MIN));
		const third = await leave(MERC.steamId, "run-3");
		expect((await third.json()) as { cooldownUntil: string }).toMatchObject({
			cooldownUntil: new Date(NOW + 135 * MIN).toISOString(),
		});

		database.seed("renown_server_heartbeats", [
			storedHeartbeat({ players: 2 }),
		]);
		signIn(MERC);
		const refused = await party("/queue");
		expect(refused.status).toBe(403);
		expect(refused.data.error).toBe(
			"You are in a queue cooldown for leaving or missing matches. The queue opens again in 15 min."
		);

		setSystemTime(new Date(NOW + 136 * MIN));
		// The game server kept sending heartbeats meanwhile.
		database.seed("renown_server_heartbeats", [
			storedHeartbeat({ players: 2 }),
		]);
		const open = await party("/queue");
		expect(open.status).toBe(200);
		expect(open.data.queue?.stage).toBe("ready");
	});

	test("a party waits for its member's cooldown", async () => {
		for (const run of ["run-1", "run-2", "run-3"]) {
			await leave(FRIEND.steamId, run);
		}
		database.seed("renown_server_heartbeats", [
			storedHeartbeat({ players: 2 }),
		]);
		signIn(MERC);
		const created = await party("/create");
		signIn(FRIEND);
		expect(
			(await party("/join", { code: created.data.party?.code })).status
		).toBe(200);
		expect((await party("/ready", { ready: true })).status).toBe(200);
		signIn(MERC);
		const refused = await party("/queue");
		expect(refused.status).toBe(403);
		expect(refused.data.error).toContain(
			"Example Friend is in a queue cooldown"
		);
	});

	test("runsLeft is for admins only", async () => {
		await leave(MERC.steamId, "run-1");
		// Signed out or not an admin: the same 403 (admin-access.ts).
		expect((await request("/api/renown/admin/leavers")).status).toBe(403);
		signIn(MERC);
		expect((await request("/api/renown/admin/leavers")).status).toBe(403);
		signIn(ADMIN, "admin");
		const view = await request("/api/renown/admin/leavers");
		expect(view.status).toBe(200);
		expect(await view.json()).toMatchObject({
			leavers: [
				{
					leavesToday: 1,
					matchesMissed: 0,
					offencesToday: { left: 1 },
					runsLeft: 1,
					steamId: MERC.steamId,
				},
			],
		});
	});
});

describe("backfill through the party queue", () => {
	test("a merc is offered the open seat of a run in progress", async () => {
		database.seed("renown_server_heartbeats", [
			storedHeartbeat({
				openRedSlots: 1,
				players: 5,
				runInProgress: true,
				wave: 3,
				waves: 7,
			}),
		]);
		signIn(MERC);
		const queued = await party("/queue");
		expect(queued.status).toBe(200);
		expect(queued.data.queue).toMatchObject({
			match: { inProgress: { wave: 3, waves: 7 }, serverId: "teufort-01" },
			stage: "ready",
		});
	});

	test("joinInProgress off keeps the merc waiting", async () => {
		database.seed("renown_server_heartbeats", [
			storedHeartbeat({
				openRedSlots: 1,
				players: 5,
				runInProgress: true,
				wave: 3,
			}),
		]);
		signIn(MERC);
		const saved = await party("/selection", {
			entryIds: [],
			joinInProgress: false,
			pick: "chosen",
		});
		expect(saved.status).toBe(200);
		expect(saved.data.party?.selection.joinInProgress).toBe(false);
		const queued = await party("/queue");
		expect(queued.data.queue).toMatchObject({
			match: null,
			stage: "searching",
		});
	});
});

describe("the run flag", () => {
	test("a short-handed run is stored with its lowest team size and still counts", async () => {
		sequence += 1;
		const response = await gameServerPost("/api/renown/server-sync", {
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			run: {
				completed: false,
				ducksEarned: 0,
				durationSeconds: 600,
				lowestTeamSize: 5,
				missionId: "short-handed-test",
				runId: "mvm_decoy-1764500001",
				shortHanded: true,
				stars: 0,
				wave: 3,
				waveStars: [],
				wavesCompleted: [1, 2],
			},
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId: MERC.steamId,
			syncedAt: new Date().toISOString(),
			xp: startingXp(),
		} satisfies RenownSyncPayload);
		expect(response.status).toBe(202);
		expect(
			database
				.documents("renown_run_sessions")
				.find((row) => row.steamId === MERC.steamId)
		).toMatchObject({ lowestTeamSize: 5, shortHanded: true, wave: 3 });
	});
});
