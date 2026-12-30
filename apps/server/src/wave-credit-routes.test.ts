import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";

import {
	mercClearedAWave,
	mercCompletedRun,
	mercHoldsWaveRecord,
	type RenownSyncPayload,
	renownSyncPayloadSchema,
	validateRenownSyncSemantics,
} from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// Wave-based completion (per merc wavesCompleted and completedRun in the
// run report) and private servers (the heartbeat answer). Example data only:
// the mercs, servers and runs below are made up.

interface AuthSession {
	user: { id: string; name: string; role?: "admin" | "member" };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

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

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const FULL = "76561198000510001";
const LATE = "76561198000510002";
const OLD_PLUGIN = "76561198000510003";
const FRIEND = "76561198000510004";
let sequence = 0;

afterAll(() => {
	setSystemTime();
});

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	setSystemTime(new Date(NOW));
});

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

type Run = NonNullable<RenownSyncPayload["run"]>;

/** A won 8-wave mission, as the squad saw it. */
function wonRun(extra: Partial<Run> = {}): Run {
	return {
		completed: true,
		ducksEarned: 3,
		durationSeconds: 1500,
		missionId: "wave-credit-test",
		runId: "mvm_decoy-1764500000",
		stars: 3,
		wave: 8,
		waveStars: [3, 3, 3, 3, 3, 3, 3, 3],
		...extra,
	};
}

function payload(steamId: string, run: Run): RenownSyncPayload {
	sequence += 1;
	return {
		contracts: [],
		map: "mvm_decoy",
		mode: "rift",
		run,
		sequence,
		serverId: "teufort-01",
		stats: {},
		steamId,
		syncedAt: new Date().toISOString(),
		xp: startingXp(),
	};
}

async function sync(steamId: string, run: Run): Promise<Response> {
	return await request("/api/renown/server-sync", {
		body: JSON.stringify(payload(steamId, run)),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

function session(steamId: string) {
	return database
		.documents("renown_run_sessions")
		.find((row) => row.steamId === steamId);
}

function board(steamId: string, scope: string) {
	return database
		.documents("renown_leaderboard_entries")
		.find((row) => row.steamId === steamId && row.scope === scope);
}

const ALL_WAVES = [1, 2, 3, 4, 5, 6, 7, 8];

describe("run report: wavesCompleted and completedRun", () => {
	test("the schema takes the new fields and an old report without them", () => {
		const withFields = renownSyncPayloadSchema.safeParse(
			payload(FULL, wonRun({ completedRun: true, wavesCompleted: ALL_WAVES }))
		);
		expect(withFields.success).toBe(true);
		if (withFields.success) {
			expect(validateRenownSyncSemantics(withFields.data)).toBeUndefined();
		}
		const old = renownSyncPayloadSchema.safeParse(payload(FULL, wonRun()));
		expect(old.success).toBe(true);
		if (old.success) {
			expect(validateRenownSyncSemantics(old.data)).toBeUndefined();
		}
	});

	test("refuses a merc completing a lost run, and waves out of order or not reached", () => {
		const check = (run: Run) => {
			const parsed = renownSyncPayloadSchema.safeParse(payload(FULL, run));
			expect(parsed.success).toBe(true);
			return parsed.success ? validateRenownSyncSemantics(parsed.data) : "";
		};
		expect(
			check(
				wonRun({
					completed: false,
					completedRun: true,
					ducksEarned: 0,
					stars: 0,
					wavesCompleted: [1, 2],
				})
			)
		).toBe("A merc cannot complete a run the squad did not complete");
		expect(check(wonRun({ wavesCompleted: [2, 1] }))).toBe(
			"Completed waves must be in order and within the waves reached"
		);
		expect(check(wonRun({ wavesCompleted: [1, 1] }))).toBe(
			"Completed waves must be in order and within the waves reached"
		);
		expect(check(wonRun({ wavesCompleted: [9] }))).toBe(
			"Completed waves must be in order and within the waves reached"
		);
		expect(
			renownSyncPayloadSchema.safeParse(
				payload(FULL, wonRun({ wavesCompleted: [0] }))
			).success
		).toBe(false);
	});

	test("the merc's completion: completedRun, or the squad's result for an old report", () => {
		expect(mercCompletedRun(wonRun())).toBe(true);
		expect(mercCompletedRun(wonRun({ completedRun: false }))).toBe(false);
		expect(mercCompletedRun(wonRun({ completedRun: true }))).toBe(true);
		const lost = wonRun({ completed: false, wave: 3, waveStars: [2, 2] });
		expect(mercClearedAWave(lost)).toBe(true);
		expect(mercClearedAWave({ ...lost, wavesCompleted: [] })).toBe(false);
		expect(mercClearedAWave({ ...lost, wavesCompleted: [2] })).toBe(true);
		// The wave record: every wave before the one reached.
		expect(mercHoldsWaveRecord(lost)).toBe(true);
		expect(mercHoldsWaveRecord({ ...lost, wavesCompleted: [1, 2] })).toBe(true);
		expect(mercHoldsWaveRecord({ ...lost, wavesCompleted: [2] })).toBe(false);
		expect(
			mercHoldsWaveRecord(wonRun({ completedRun: false, wavesCompleted: [8] }))
		).toBe(false);
		expect(
			mercHoldsWaveRecord(
				wonRun({ completedRun: true, wavesCompleted: ALL_WAVES })
			)
		).toBe(true);
	});

	test("a merc who joined in the last wave gets no mission, no records and no Tour of Duty clear", async () => {
		expect(
			(
				await sync(
					FULL,
					wonRun({ completedRun: true, wavesCompleted: ALL_WAVES })
				)
			).status
		).toBe(202);
		expect(
			(await sync(LATE, wonRun({ completedRun: false, wavesCompleted: [8] })))
				.status
		).toBe(202);

		expect(session(FULL)).toMatchObject({
			completed: true,
			squadCompleted: true,
			wavesCompleted: ALL_WAVES,
		});
		expect(session(LATE)).toMatchObject({
			completed: false,
			squadCompleted: true,
			wavesCompleted: [8],
		});
		// Records.
		expect(board(FULL, "mission")).toMatchObject({ value: 1500 });
		expect(board(FULL, "wave")).toMatchObject({ value: 8 });
		expect(board(LATE, "mission")).toBeUndefined();
		expect(board(LATE, "wave")).toBeUndefined();
		// Tour of Duty and mission progress read the completed runs.
		const cleared = (steamId: string) =>
			database
				.collection("renown_run_sessions")
				.distinct("missionId", { completed: true, steamId });
		expect(await cleared(FULL)).toEqual(["wave-credit-test"]);
		expect(await cleared(LATE)).toEqual([]);
	});

	test("a run a cheat was used in is kept, but is no clear and no record", async () => {
		const marked = wonRun({
			completedRun: true,
			invalid: true,
			wavesCompleted: ALL_WAVES,
		});
		expect(mercCompletedRun(marked)).toBe(false);
		expect(mercCompletedRun(wonRun({ invalid: true }))).toBe(false);
		expect(mercHoldsWaveRecord(marked)).toBe(false);
		expect((await sync(FULL, marked)).status).toBe(202);
		expect(session(FULL)).toMatchObject({
			completed: false,
			invalid: true,
			squadCompleted: true,
			wavesCompleted: ALL_WAVES,
		});
		expect(board(FULL, "mission")).toBeUndefined();
		expect(board(FULL, "wave")).toBeUndefined();
		// Tour of Duty and mission progress read the completed runs.
		expect(
			await database
				.collection("renown_run_sessions")
				.distinct("missionId", { completed: true, steamId: FULL })
		).toEqual([]);
		// The mission started over counts again, under the same run id too.
		const { invalid: _invalid, ...fair } = marked;
		expect((await sync(FULL, fair)).status).toBe(202);
		expect(session(FULL)).toMatchObject({ completed: true, invalid: false });
		expect(board(FULL, "mission")).toMatchObject({ value: 1500 });
		expect(board(FULL, "wave")).toMatchObject({ value: 8 });
	});

	test("AFK time is kept with the merc's run and shown on its report", async () => {
		const afk = {
			counts: false,
			of: 900,
			seconds: 600,
			waves: [{ counts: false, of: 120, seconds: 90, wave: 3 }],
		};
		const waves = ALL_WAVES.filter((wave) => wave !== 3);
		const away = wonRun({ afk, completedRun: false, wavesCompleted: waves });
		expect((await sync(LATE, away)).status).toBe(202);
		expect((await sync(FULL, wonRun({ completedRun: true }))).status).toBe(202);
		const { sessions } = (await (await request("/api/renown/runs")).json()) as {
			sessions: { afk?: unknown; id: string }[];
		};
		const shown = (steamId: string) =>
			sessions.find((entry) => entry.id.endsWith(steamId));
		expect(shown(LATE)?.afk).toEqual(afk);
		// Nothing for a merc who was not AFK, never "0".
		expect(shown(FULL)).toBeDefined();
		expect(shown(FULL)?.afk).toBeUndefined();
	});

	test("an old report without the fields keeps today's behaviour", async () => {
		expect((await sync(OLD_PLUGIN, wonRun())).status).toBe(202);
		const row = session(OLD_PLUGIN);
		expect(row).toMatchObject({ completed: true, squadCompleted: true });
		expect(row?.wavesCompleted).toBeUndefined();
		expect(board(OLD_PLUGIN, "mission")).toMatchObject({ value: 1500 });
		expect(board(OLD_PLUGIN, "wave")).toMatchObject({ value: 8 });
	});

	test("a later report without the list keeps the list an earlier one sent", async () => {
		await sync(FULL, wonRun({ completedRun: true, wavesCompleted: ALL_WAVES }));
		await sync(FULL, wonRun({ completedRun: true }));
		expect(session(FULL)?.wavesCompleted).toEqual(ALL_WAVES);
	});
});

async function heartbeat(serverId = "teufort-01") {
	sequence += 1;
	const response = await request("/api/renown/server-heartbeat", {
		body: JSON.stringify({
			connectAddress: "203.0.113.5:27015",
			label: serverId,
			map: "mvm_decoy",
			maxPlayers: 6,
			missionId: "",
			mode: "rift",
			players: 0,
			sequence,
			serverId,
			status: "quiet",
			syncedAt: new Date().toISOString(),
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	return {
		data: (await response.json()) as {
			accepted?: boolean;
			allow?: string[];
			private?: boolean;
		},
		status: response.status,
	};
}

async function setAccess(serverId: string, body: unknown) {
	const response = await request(
		`/api/renown/admin/servers/${serverId}/access`,
		{
			body: JSON.stringify(body),
			headers: { "content-type": "application/json", origin: ORIGIN },
			method: "POST",
		}
	);
	return {
		data: (await response.json()) as Record<string, unknown>,
		status: response.status,
	};
}

function admin() {
	authSession = {
		user: { id: "admin-1", name: "Example Admin", role: "admin" },
	};
}

/** A heartbeat answer: the server's access, and no Admin announcement
 * running (announcement-store.ts). */
function accessAnswer(allow: string[], isPrivate: boolean) {
	// No queued mercs here or on their way (inbound.inc).
	return {
		accepted: true,
		allow,
		announcements: [],
		inbound: [],
		private: isPrivate,
		queued: [],
		// No workshop mission (workshop-run-store.ts).
		workshop: null,
	};
}

describe("private servers", () => {
	test("a server is public by default and the heartbeat answer says so", async () => {
		const answer = await heartbeat();
		expect(answer.status).toBe(202);
		expect(answer.data).toEqual(accessAnswer([], false));
	});

	test("an admin marks a server private; the heartbeat answer carries the list", async () => {
		await heartbeat();
		admin();
		const saved = await setAccess("teufort-01", {
			allow: [FULL, FRIEND, FULL],
			private: true,
		});
		expect(saved.status).toBe(200);
		expect(saved.data).toMatchObject({
			allow: [FULL, FRIEND],
			private: true,
			saved: true,
			serverId: "teufort-01",
		});
		const read = await request("/api/renown/admin/servers/teufort-01/access");
		expect(await read.json()).toEqual({
			allow: [FULL, FRIEND],
			private: true,
			serverId: "teufort-01",
		});

		const answer = await heartbeat();
		expect(answer.data).toEqual(accessAnswer([FULL, FRIEND], true));
		// The live list and the queue leave it out.
		const row = database
			.documents("renown_server_heartbeats")
			.find((entry) => entry.serverId === "teufort-01");
		expect(row?.private).toBe(true);
		// Another server stays public.
		expect((await heartbeat("expeditions-01")).data.private).toBe(false);

		// Public again: nobody is turned away.
		await setAccess("teufort-01", { allow: [FULL], private: false });
		expect((await heartbeat()).data).toEqual(accessAnswer([], false));
	});

	test("only an admin sets it, and only with SteamID64s", async () => {
		expect(
			(await setAccess("teufort-01", { allow: [], private: true })).status
		).toBe(403);
		admin();
		expect(
			(await setAccess("teufort-01", { allow: ["STEAM_0:1:1"], private: true }))
				.status
		).toBe(400);
		expect(
			(await setAccess("teufort-01", { allow: [], private: "yes" })).status
		).toBe(400);
		expect(
			(await setAccess("Bad Server", { allow: [], private: true })).status
		).toBe(400);
	});
});
