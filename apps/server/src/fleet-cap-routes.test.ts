import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type { FleetCapView } from "@renown/game-data";
import { Hono } from "hono";

import type { AppEnv } from "./http";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";

// The admin page's server cap (routes/fleet-cap.ts). Example data only: the
// accounts below are made up.

interface AuthSession {
	user: { id: string; name: string; role?: string };
}

const database = createFakeMongoClient();
let authSession: AuthSession | null = null;
// The same token and server ids as the other route tests: the game server
// list is read once per process, whichever test file loads it first.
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
// The cap's routes on an app of their own, so this test does not load the
// whole API (index.ts) and every route it registers.
const { registerFleetCapRoutes } = await import("./routes/fleet-cap");
const { registerQueueRoutes } = await import("./routes/queue");
const app = new Hono<AppEnv>();
registerFleetCapRoutes(app);
registerQueueRoutes(app);

const ADMIN = { id: "fleet-cap-admin-1", name: "Example Admin", role: "admin" };
const MERC = { id: "fleet-cap-merc-1", name: "Example Merc" };
const NOW = Date.parse("2026-12-01T05:00:00.000Z");
const PATH = "/api/renown/admin/fleet";

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

async function postJson(body: unknown): Promise<Response> {
	return await request(PATH, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json", origin: ORIGIN },
		method: "POST",
	});
}

/** Sets a cap as the page does: from the one it shows. */
async function setCap(maxActive: number): Promise<Response> {
	const { maxActive: from } = (await (
		await request(PATH)
	).json()) as FleetCapView;
	return await postJson({ from, maxActive });
}

beforeEach(() => {
	database.clear();
	authSession = null;
	testEnv.RENOWN_FLEET = "off";
	setSystemTime(new Date(NOW));
});

afterAll(() => {
	setSystemTime();
});

describe("Server cap API", () => {
	test("guests and non-admins can neither read nor change it", async () => {
		expect((await request(PATH)).status).toBe(403);
		expect((await postJson({ maxActive: 500 })).status).toBe(403);
		authSession = { user: MERC };
		expect((await request(PATH)).status).toBe(403);
		expect((await postJson({ maxActive: 500 })).status).toBe(403);
		expect(database.documents("renown_fleet_cap")).toHaveLength(0);
	});

	test("an admin sees the default cap and what runs now", async () => {
		authSession = { user: ADMIN };
		const response = await request(PATH);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		const view = (await response.json()) as FleetCapView;
		expect(view).toEqual({
			atCap: false,
			history: [],
			maxActive: 10,
			set: false,
			updatedAt: null,
			updatedBy: null,
			usage: {
				active: 0,
				byPlaylist: [],
				pooled: 0,
				provider: "off",
				unknown: 0,
			},
		});
	});

	test("an admin sets the cap, and the change is noted with who and when", async () => {
		authSession = { user: ADMIN };
		const saved = await setCap(3);
		expect(saved.status).toBe(200);
		const view = (await saved.json()) as FleetCapView;
		expect(view.maxActive).toBe(3);
		expect(view.set).toBe(true);
		expect(view.updatedBy).toEqual({ id: ADMIN.id, name: ADMIN.name });
		expect(view.history).toEqual([
			{
				at: "2026-12-01T05:00:00.000Z",
				by: { id: ADMIN.id, name: ADMIN.name },
				new: 3,
				old: 10,
			},
		]);

		setSystemTime(new Date(NOW + 60_000));
		await setCap(0);
		// Saving the same cap again adds nothing.
		await setCap(0);
		const read = (await (await request(PATH)).json()) as FleetCapView;
		expect(read.maxActive).toBe(0);
		expect(read.atCap).toBe(true);
		expect(read.history.map((entry) => [entry.old, entry.new])).toEqual([
			[3, 0],
			[10, 3],
		]);
	});

	test("a cap set from an old copy of the page is refused", async () => {
		authSession = { user: ADMIN };
		expect((await postJson({ from: 10, maxActive: 3 })).status).toBe(200);
		setSystemTime(new Date(NOW + 60_000));
		const stale = await postJson({ from: 10, maxActive: 12 });
		expect(stale.status).toBe(409);
		expect(await stale.json()).toEqual({
			error:
				"Somebody changed the server cap after you opened this page. Nothing was saved. Look at what is set now, then make your change.",
		});
		expect((await postJson({ maxActive: 12 })).status).toBe(409);
		const [kept] = database.documents("renown_fleet_cap");
		expect(kept?.maxActive).toBe(3);
		expect(kept?.history).toHaveLength(1);
		expect((await postJson({ from: 3, maxActive: 12 })).status).toBe(200);
	});

	test("two caps at the same moment: one is saved, one is refused", async () => {
		authSession = { user: ADMIN };
		const both = () =>
			Promise.all([
				postJson({ from: 10, maxActive: 3 }),
				postJson({ from: 10, maxActive: 4 }),
			]);
		const statuses = (await both()).map(({ status }) => status);
		expect(statuses.sort()).toEqual([200, 409]);
	});

	test("a stop goes through from any copy of the page", async () => {
		authSession = { user: ADMIN };
		await setCap(3);
		setSystemTime(new Date(NOW + 60_000));
		expect((await postJson({ maxActive: 0 })).status).toBe(200);
		expect((await setCap(5)).status).toBe(200);
		setSystemTime(new Date(NOW + 120_000));
		expect((await postJson({ from: 3, maxActive: 0 })).status).toBe(200);
		expect(database.documents("renown_fleet_cap")[0]?.maxActive).toBe(0);
	});

	test("a cap out of range or of the wrong shape is refused in plain words", async () => {
		authSession = { user: ADMIN };
		for (const [body, error] of [
			[{ maxActive: -1 }, "The server cap must be between 0 and 1000"],
			[{ maxActive: 1001 }, "The server cap must be between 0 and 1000"],
			[{ maxActive: 2.5 }, "The server cap must be a whole number"],
			[{ maxActive: "5" }, "The server cap must be a whole number"],
			[{}, "The server cap must be a whole number"],
			[{ maxActive: 5, minActive: 1 }, "Unknown field minActive"],
			[[5], "Send { from, maxActive }"],
		] as const) {
			const response = await postJson(body);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error: error });
		}
		expect(database.documents("renown_fleet_cap")).toHaveLength(0);
	});

	test("a body that is not JSON is refused", async () => {
		authSession = { user: ADMIN };
		const response = await request(PATH, {
			body: "maxActive=5",
			headers: { "content-type": "text/plain", origin: ORIGIN },
			method: "POST",
		});
		expect(response.status).toBe(415);
	});

	test("a cap of 0 shows every playlist busy in the lobby, and raising it clears that", async () => {
		testEnv.RENOWN_FLEET = "simulated";
		authSession = { user: ADMIN };
		// The lobby is worked out at most every 2 seconds, so each read is later.
		let at = NOW;
		const fleetStates = async () => {
			at += 5000;
			setSystemTime(new Date(at));
			const lobby = (await (await request("/api/renown/lobby")).json()) as {
				playlists: { fleet: string }[];
			};
			return new Set(lobby.playlists.map((playlist) => playlist.fleet));
		};
		expect(await fleetStates()).toEqual(new Set(["idle"]));
		expect((await setCap(0)).status).toBe(200);
		expect(await fleetStates()).toEqual(new Set(["busy"]));
		expect((await setCap(4)).status).toBe(200);
		expect(await fleetStates()).toEqual(new Set(["idle"]));
	});
});
