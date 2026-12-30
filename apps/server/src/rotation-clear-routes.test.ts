// Rotation clears (game-data rotation-clears.ts) through the game server
// sync: paid once per merc, mission and round, again when it rotates back.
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
	getPlaylistState,
	missionKey,
	MVM_MISSIONS,
	type PlaylistEntry,
	ROTATION_CLEAR_KIND,
	rotationClearXp,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { syncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, stats and dates below are made up.

interface AuthSession {
	user: { id: string; name: string };
}

interface MiddlewareContext {
	set: (name: string, value: unknown) => void;
}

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

const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;
let sequence = 0;

const ada = {
	id: "clear-merc-1",
	name: "Example Clearer",
	steamId: "76561198000008101",
};

const baseXp = syncXp(0);

function syncBody(
	fields: Partial<RenownSyncPayload> = {}
): Record<string, unknown> {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		contracts: [],
		map: "mvm_decoy",
		mode: "rift",
		sequence,
		serverId: "teufort-01",
		stats: {},
		steamId: ada.steamId,
		syncedAt: new Date(clock).toISOString(),
		xp: baseXp,
		...fields,
	};
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

interface SyncAnswer {
	contractXp?: {
		id: string;
		kind?: string;
		period?: string;
		title: string;
		xp: number;
	}[];
	mastery?: unknown[];
	error?: string;
}

async function sync(fields: Partial<RenownSyncPayload> = {}) {
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify(syncBody(fields)),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	const data = (await response.json()) as SyncAnswer;
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return data.contractXp ?? [];
}

beforeEach(() => {
	database.clear();
	authSession = null;
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
});

afterAll(() => {
	setSystemTime();
});

const WEEK = 7 * 86_400_000;
let runs = 0;

/** A won (or lost) run of this entry, as the plugin reports it. */
function wonRun(entry: PlaylistEntry, completed = true) {
	runs += 1;
	return {
		map: entry.mapId,
		playlistId: "missions" as const,
		run: {
			completed,
			ducksEarned: completed ? 3 : 0,
			durationSeconds: 1500,
			missionId: missionKey(entry.popfile ?? ""),
			runId: `example-clear-run-${runs}`,
			stars: completed ? 3 : 0,
			wave: entry.waves ?? 1,
			waveStars: [],
		},
	};
}

/** The first Missions entry in rotation at this time. */
function missionAt(at: number): PlaylistEntry {
	const entry = getPlaylistState("missions", new Date(at)).current.entries.find(
		(candidate) => candidate.popfile
	);
	if (!entry) {
		throw new Error("No Missions entry to test with");
	}
	return entry;
}

/** The start of a later week whose round runs this mission again. */
function returnOf(entry: PlaylistEntry, from: number): number {
	for (let week = 1; week <= 120; week += 1) {
		const at = from + week * WEEK;
		const state = getPlaylistState("missions", new Date(at));
		if (state.current.entries.some((candidate) => candidate.id === entry.id)) {
			return Date.parse(state.current.startsAt) + 3_600_000;
		}
	}
	throw new Error("The mission never comes back in rotation");
}

describe("Rotation clears", () => {
	test("a clear pays once per round, and again when the mission comes back", async () => {
		const entry = missionAt(clock);
		const xp = rotationClearXp(entry);
		expect(xp).toBeGreaterThanOrEqual(200);
		expect(xp).toBeLessThanOrEqual(800);

		// A lost run pays nothing.
		expect(await sync(wonRun(entry, false))).toEqual([]);

		const paid = await sync(wonRun(entry));
		expect(paid).toMatchObject([
			{ id: entry.id, kind: ROTATION_CLEAR_KIND, title: entry.title, xp },
		]);

		// A second clear in the same round, from any server, pays nothing.
		expect(await sync(wonRun(entry))).toEqual([]);
		expect(
			await sync({ ...wonRun(entry), serverId: "expeditions-01" })
		).toEqual([]);
		expect(database.documents("renown_rotation_clears")).toHaveLength(1);

		// Back in rotation: the clear pays again, once.
		clock = returnOf(entry, clock);
		setSystemTime(new Date(clock));
		const again = await sync(wonRun(entry));
		expect(again).toMatchObject([
			{ id: entry.id, kind: ROTATION_CLEAR_KIND, title: entry.title, xp },
		]);
		// Each names its round, so the second is news of its own.
		expect(paid[0]?.period).toBeTruthy();
		expect(again[0]?.period).toBeTruthy();
		expect(again[0]?.period).not.toBe(paid[0]?.period);
		expect(await sync(wonRun(entry))).toEqual([]);
		expect(database.documents("renown_rotation_clears")).toHaveLength(2);
	});

	test("a run won after the playlist turned pays the round it began in", async () => {
		const missionsAt = (at: number) =>
			getPlaylistState("missions", new Date(at)).current;
		const round = missionsAt(clock);
		const turn = Date.parse(round.endsAt);
		const next = new Set(
			missionsAt(turn).entries.map((candidate) => candidate.popfile)
		);
		const entry = round.entries.find(
			(candidate) => candidate.popfile && !next.has(candidate.popfile)
		);
		if (!entry) {
			throw new Error("Every mission stays for the next round");
		}
		const won = wonRun(entry);
		clock = turn - 20 * 60_000;
		expect(
			await sync({
				...won,
				run: { ...won.run, completed: false, ducksEarned: 0, stars: 0 },
			})
		).toEqual([]);

		clock = turn;
		expect(await sync(won)).toMatchObject([
			{
				id: entry.id,
				kind: ROTATION_CLEAR_KIND,
				period: round.key,
				xp: rotationClearXp(entry),
			},
		]);
		// One that began after the turn is out of rotation.
		expect(await sync(wonRun(entry))).toEqual([]);
		expect(database.documents("renown_rotation_clears")).toHaveLength(1);
	});

	test("a mission out of rotation pays no clear", async () => {
		const inRotation = new Set(
			getPlaylistState("missions", new Date(clock)).current.entries.map(
				(candidate) => candidate.popfile
			)
		);
		const elsewhere = MVM_MISSIONS.find(
			(mission) => !inRotation.has(mission.popfile)
		);
		if (!elsewhere) {
			throw new Error("Every mission is in rotation");
		}
		const entry = {
			...missionAt(clock),
			mapId: elsewhere.mapId,
			popfile: elsewhere.popfile,
			waves: elsewhere.waves,
		};
		expect(await sync(wonRun(entry))).toEqual([]);
		expect(database.documents("renown_rotation_clears")).toHaveLength(0);
	});

	test("a clear with no room in the answer is paid on the next sync", async () => {
		const entry = missionAt(clock);
		database.seed("renown_rotation_clears", [
			{
				_id: `${ada.steamId}:${entry.id}:waiting`,
				announcedAt: null,
				announcedBy: null,
				entryId: entry.id,
				missionId: missionKey(entry.popfile ?? ""),
				playlistId: "missions",
				roundKey: "waiting",
				steamId: ada.steamId,
				struckAt: new Date(clock),
				title: entry.title,
				xp: 300,
			},
		]);
		expect(await sync()).toEqual([
			{
				id: entry.id,
				kind: ROTATION_CLEAR_KIND,
				period: "waiting",
				title: entry.title,
				xp: 300,
			},
		]);
		expect(await sync()).toEqual([]);
	});
});
