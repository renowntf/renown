// Class clears (game-data class-clears.ts) through the game server sync:
// each wave and mission pays once per class, all nine classes pay a bonus.
import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	spyOn,
	test,
} from "bun:test";
import {
	CLASS_CLEAR_KIND,
	CLASS_ROSTER_XP,
	CLASS_WAVE_CLEAR_XP,
	classClearClassLabel,
	classMissionClearXp,
	TF_CLASS_IDS,
	type TfClassId,
} from "@renown/game-data";

import type { RenownSyncPayload } from "./renown-sync-schema";
import { failingUpdatesWhile } from "./test-helpers/collection-faults";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { syncXp } from "./test-helpers/sync-payload";

// Example data only: the mercs, servers, runs and dates below are made up.

const database = createFakeMongoClient();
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
		api: { getSession: async () => null },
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
		() =>
		async (
			context: { set: (name: string, value: unknown) => void },
			next: () => Promise<void>
		) => {
			context.set("log", {});
			await next();
		},
}));
mock.module("evlog/fs", () => ({ createFsDrain: () => undefined }));

const { default: app } = await import("./index");

const START = Date.parse("2026-11-20T12:00:00.000Z");
const STEAM = "76561198000008201";
// Doe's Drill: 8 waves.
const MISSION = "mvm_decoy";
const WAVES = [1, 2, 3, 4, 5, 6, 7, 8];
const MISSION_XP = classMissionClearXp(WAVES.length);
let clock = START;
let sequence = 0;
let runs = 0;

interface Payout {
	id: string;
	kind?: string;
	title: string;
	xp: number;
}

function syncBody(fields: Partial<RenownSyncPayload>): Record<string, unknown> {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		contracts: [],
		map: MISSION,
		mode: "rift",
		sequence,
		serverId: "teufort-01",
		stats: {},
		steamId: STEAM,
		syncedAt: new Date(clock).toISOString(),
		xp: syncXp(0),
		...fields,
	};
}

async function post(fields: Partial<RenownSyncPayload>): Promise<Response> {
	return await app.request(
		new Request("http://renown.test/api/renown/server-sync", {
			body: JSON.stringify(syncBody(fields)),
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		})
	);
}

/** The class clear payouts of one sync (rotation clears may come too). */
async function sync(
	fields: Partial<RenownSyncPayload> = {}
): Promise<Payout[]> {
	const response = await post(fields);
	const data = (await response.json()) as {
		contractXp?: Payout[];
		error?: string;
	};
	expect(data.error).toBeUndefined();
	expect(response.status).toBe(202);
	return (data.contractXp ?? []).filter(
		(payout) => payout.kind === CLASS_CLEAR_KIND
	);
}

/** A run of Doe's Drill as the plugin reports it. */
function run(
	classId: TfClassId,
	waveClasses: TfClassId[] | undefined,
	fields: Partial<RenownSyncPayload> = {}
): Partial<RenownSyncPayload> {
	runs += 1;
	const completed = (waveClasses?.length ?? WAVES.length) === WAVES.length;
	return {
		playlistId: "missions",
		run: {
			classId,
			completed,
			completedRun: completed,
			ducksEarned: 0,
			durationSeconds: 1500,
			missionId: MISSION,
			runId: `example-class-run-${runs}`,
			stars: 0,
			wave: WAVES.length,
			waveClasses,
			waveStars: [],
			wavesCompleted: waveClasses
				? WAVES.slice(0, waveClasses.length)
				: undefined,
		},
		...fields,
	};
}

const all = (classId: TfClassId): TfClassId[] => WAVES.map(() => classId);

beforeEach(() => {
	database.clear();
	sequence = 0;
	clock = START;
	setSystemTime(new Date(clock));
});

afterAll(() => {
	setSystemTime();
});

describe("Class clears", () => {
	test("each class pays its waves and the mission once", async () => {
		const swapped: TfClassId[] = [
			"soldier",
			"soldier",
			...all("medic").slice(2),
		];
		const first = await sync(run("medic", swapped));
		expect(first).toHaveLength(1);
		expect(first[0]).toMatchObject({
			title: "Doe's Drill: mission, 8 waves as 2 classes",
			xp: WAVES.length * CLASS_WAVE_CLEAR_XP + MISSION_XP,
		});

		// The same run again, from any server, pays nothing.
		expect(await sync(run("medic", swapped))).toEqual([]);
		expect(
			await sync(run("medic", swapped, { serverId: "expeditions-01" }))
		).toEqual([]);

		// Medic's waves 1 and 2 were never cleared as Medic: they pay now.
		expect(await sync(run("medic", all("medic")))).toEqual([
			expect.objectContaining({
				title: "Medic on Doe's Drill: 2 waves",
				xp: 2 * CLASS_WAVE_CLEAR_XP,
			}),
		]);

		// Another class pays the whole mission again.
		expect(await sync(run("pyro", all("pyro")))).toEqual([
			expect.objectContaining({
				title: "Pyro on Doe's Drill: mission, 8 waves",
				xp: WAVES.length * CLASS_WAVE_CLEAR_XP + MISSION_XP,
			}),
		]);
	});

	test("a lost run pays its cleared waves, no mission", async () => {
		expect(await sync(run("heavy", ["heavy", "heavy", "heavy"]))).toEqual([
			expect.objectContaining({
				title: "Heavy on Doe's Drill: 3 waves",
				xp: 3 * CLASS_WAVE_CLEAR_XP,
			}),
		]);
	});

	test("a run a cheat was used in strikes none, and the next one pays", async () => {
		const marked = run("sniper", all("sniper"));
		if (marked.run) {
			marked.run.invalid = true;
		}
		expect(await sync(marked)).toEqual([]);
		expect(await sync(run("sniper", all("sniper")))).toEqual([
			expect.objectContaining({
				title: "Sniper on Doe's Drill: mission, 8 waves",
			}),
		]);
	});

	test("the ninth class pays the roster bonus", async () => {
		const others = TF_CLASS_IDS.slice(0, -1);
		const last: TfClassId = "spy";
		expect(TF_CLASS_IDS.at(-1)).toBe(last);
		// One run after another, as a merc plays them.
		for (const classId of others) {
			// biome-ignore lint/performance/noAwaitInLoops: each sync follows the last
			await sync(run(classId, undefined));
		}
		expect(await sync(run(last, undefined))).toEqual([
			expect.objectContaining({
				title: `${classClearClassLabel(last)} on Doe's Drill: mission, all nine classes`,
				xp: MISSION_XP + CLASS_ROSTER_XP,
			}),
		]);
		expect(database.documents("renown_class_clears")).toHaveLength(10);
	});

	test("a roster bonus whose write failed comes with the next win, once", async () => {
		for (const classId of TF_CLASS_IDS.slice(0, -1)) {
			// biome-ignore lint/performance/noAwaitInLoops: each sync follows the last
			await sync(run(classId, undefined));
		}
		// The database keeps the ninth class and loses the bonus.
		const plain = database.collection;
		const collections = spyOn(database, "collection").mockImplementation(
			(name) =>
				name === "renown_class_clears"
					? failingUpdatesWhile(plain(name), (filter) =>
							String(filter._id).endsWith(":roster")
						)
					: plain(name)
		);
		try {
			expect(await sync(run("spy", undefined))).toEqual([]);
		} finally {
			collections.mockRestore();
		}
		expect(database.documents("renown_class_clears")).toHaveLength(9);

		expect(await sync(run("scout", undefined))).toEqual([
			expect.objectContaining({
				title: "Spy on Doe's Drill: mission, all nine classes",
				xp: MISSION_XP + CLASS_ROSTER_XP,
			}),
		]);
		expect(await sync(run("scout", undefined))).toEqual([]);
		expect(database.documents("renown_class_clears")).toHaveLength(10);
	});

	test("endless playlists pay no class clears", async () => {
		expect(
			await sync(run("scout", all("scout"), { playlistId: "expeditions" }))
		).toEqual([]);
		expect(database.documents("renown_class_clears")).toHaveLength(0);
	});

	test("what is over the payout cap waits for the next sync", async () => {
		database.seed(
			"renown_class_clears",
			Array.from({ length: 30 }, (_, index) => ({
				_id: `${STEAM}:example_${index}:soldier`,
				announcedAt: null,
				announcedBy: null,
				classId: "soldier",
				kind: "mission",
				missionId: `example_${index}`,
				steamId: STEAM,
				struckAt: new Date(clock + index),
				wave: null,
				xp: 300,
			}))
		);
		const first = await sync();
		expect(first[0]?.xp).toBe(4800);
		expect(first[0]?.title).toBe("16 class clears on 16 missions");
		expect((await sync())[0]?.xp).toBe(4200);
		expect(await sync()).toEqual([]);
	});

	test("wave classes must match the cleared waves", async () => {
		const report = run("sniper", ["sniper", "sniper"]);
		if (!report.run) {
			throw new Error("The example run has no report");
		}
		const response = await post({
			...report,
			run: { ...report.run, waveClasses: ["sniper"] },
		});
		expect(response.status).toBe(400);
	});

	test("the player route lists clears by mission", async () => {
		await sync(run("engineer", ["engineer", "engineer"]));
		const response = await app.request(
			new Request(`http://renown.test/api/renown/class-clears/player/${STEAM}`)
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			missions: [
				{
					classes: [],
					missionId: MISSION,
					roster: false,
					waves: { engineer: [1, 2] },
				},
			],
			steamId: STEAM,
			xp: 2 * CLASS_WAVE_CLEAR_XP,
		});
	});
});
