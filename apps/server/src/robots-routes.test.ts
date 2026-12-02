import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import type {
	RobotCatalog,
	RobotLog,
	RobotReportAnswer,
	RobotReportEntry,
} from "@renown/game-data";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// Example data only: the mercs, servers, batches and counts below are made up.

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

/** When set, every catalog write fails, as when the database goes away. */
let catalogDown = false;

function batches() {
	const collection = database.collection("renown_robot_batches");
	return {
		...collection,
		// MongoDB refuses a second document with the same _id.
		insertOne: async (document: Record<string, unknown>) => {
			if (await collection.findOne({ _id: document._id })) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
			return collection.insertOne(document);
		},
	};
}

function catalog() {
	const collection = database.collection("renown_robots");
	return {
		...collection,
		updateOne: async (...args: Parameters<typeof collection.updateOne>) => {
			if (catalogDown) {
				throw new Error("Example outage");
			}
			return await collection.updateOne(...args);
		},
	};
}

mock.module("@renown/db", () => ({
	client: {
		collection: (name: string) => {
			if (name === "renown_robot_batches") {
				return batches();
			}
			if (name === "renown_robots") {
				return catalog();
			}
			return database.collection(name);
		},
	},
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
/** The API's clock, moved a minute on for every report. */
let clock = START;
let batchCounter = 0;

const ada = {
	id: "robot-merc-1",
	name: "Example Collector",
	steamId: "76561198000003001",
};
const ben = {
	id: "robot-merc-2",
	name: "Example Bystander",
	steamId: "76561198000003002",
};
/** Signed in, but no Steam account linked. */
const cy = { id: "robot-merc-3", name: "Example Newcomer" };

function robot(
	name: string,
	id: string,
	fields: Partial<RobotReportEntry> = {}
): RobotReportEntry {
	return {
		boss: false,
		class: "soldier",
		destroyed: 0,
		giant: false,
		icon: "soldier",
		id,
		name,
		seen: 1,
		...fields,
	};
}

const rapidFire = robot(
	"Giant Rapid Fire Soldier",
	"giant-rapid-fire-soldier",
	{
		giant: true,
		icon: "soldier_spammer",
		seen: 2,
	}
);
const champ = robot("Heavyweight Champ", "heavyweight-champ", {
	class: "heavy",
	destroyed: 3,
	icon: "heavy_champ",
	seen: 4,
});

function reportBody(
	robots: unknown[],
	fields: Record<string, unknown> = {}
): Record<string, unknown> {
	batchCounter += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	return {
		batch: `batch-${batchCounter}`,
		map: "mvm_decoy",
		missionId: "mvm_decoy",
		robots,
		serverId: "teufort-01",
		steamId: ada.steamId,
		syncedAt: new Date(clock).toISOString(),
		...fields,
	};
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

async function postReport(
	body: unknown,
	token: string | null = syncToken
): Promise<{
	data: RobotReportAnswer & { error?: string };
	response: Response;
	status: number;
}> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
	};
	if (token) {
		headers.authorization = `Bearer ${token}`;
	}
	const response = await request("/api/renown/server-robots", {
		body: JSON.stringify(body),
		headers,
		method: "POST",
	});
	return {
		data: (await response.json()) as never,
		response,
		status: response.status,
	};
}

/** Sends a report that must be counted. */
async function report(
	robots: RobotReportEntry[],
	fields: Record<string, unknown> = {}
): Promise<RobotReportAnswer> {
	const answer = await postReport(reportBody(robots, fields));
	expect(answer.data.error).toBeUndefined();
	expect(answer.status).toBe(202);
	return answer.data;
}

function logRow(steamId: string, robotId: string) {
	return database
		.documents("renown_robot_log")
		.find((doc) => doc._id === `${steamId}:${robotId}`);
}

async function getJson<T>(
	path: string
): Promise<{ data: T; response: Response }> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return { data: (await response.json()) as T, response };
}

beforeEach(() => {
	database.clear();
	authSession = null;
	catalogDown = false;
	batchCounter = 0;
	clock = START;
	setSystemTime(new Date(clock));
	database.seed("account", [
		{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
		{ accountId: ben.steamId, providerId: "steam", userId: ben.id },
	]);
});

afterAll(() => {
	setSystemTime();
});

describe("Reporting robots", () => {
	test("only a known game server with the sync token may report", async () => {
		expect((await postReport(reportBody([rapidFire]), null)).status).toBe(503);
		expect(
			(await postReport(reportBody([rapidFire]), "wrong-token")).status
		).toBe(503);
		const stranger = await postReport(
			reportBody([rapidFire], { serverId: "stranger-01" })
		);
		expect(stranger.status).toBe(403);
		expect(stranger.data.error).toBe("Unknown sync server");
		const form = await request("/api/renown/server-robots", {
			body: "x=1",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/x-www-form-urlencoded",
			},
			method: "POST",
		});
		expect(form.status).toBe(415);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a report of the wrong shape is refused", async () => {
		const refused = async (body: unknown) => {
			const answer = await postReport(body);
			expect(answer.status).toBe(400);
			expect(answer.data.error).toBe("Invalid robot report");
		};
		await refused(reportBody([rapidFire], { cheats: true }));
		await refused(reportBody([]));
		await refused(reportBody([rapidFire], { steamId: "123" }));
		await refused(reportBody([rapidFire], { syncedAt: "yesterday" }));
		await refused(reportBody([{ ...rapidFire, extra: 1 }]));
		await refused(reportBody([{ ...rapidFire, class: "civilian" }]));
		await refused(reportBody([{ ...rapidFire, seen: -1 }]));
		await refused(reportBody([{ ...rapidFire, seen: 1.5 }]));
		await refused(reportBody([{ ...rapidFire, destroyed: 5001 }]));
		await refused(reportBody([{ ...rapidFire, icon: "Soldier Spammer" }]));
		await refused(reportBody([{ ...rapidFire, name: "" }]));
		await refused(reportBody([{ ...rapidFire, name: "Bad\nName" }]));
		await refused(reportBody([{ ...rapidFire, name: "x".repeat(64) }]));
		await refused(reportBody([{ ...rapidFire, id: "Giant_Soldier" }]));
		await refused(
			reportBody(
				Array.from({ length: 49 }, (_, index) =>
					robot(`Example Robot ${index}`, `example-robot-${index}`)
				)
			)
		);
		const broken = await request("/api/renown/server-robots", {
			body: "{",
			headers: {
				authorization: `Bearer ${syncToken}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(broken.status).toBe(400);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
	});

	test("a report that breaks the robot rules is refused", async () => {
		const refused = async (body: unknown) => {
			const answer = await postReport(body);
			expect(answer.status).toBe(400);
			return answer.data.error;
		};
		expect(
			await refused(reportBody([{ ...rapidFire, id: "giant-soldier" }]))
		).toBe("Robot id does not match its name");
		expect(await refused(reportBody([rapidFire, { ...rapidFire }]))).toBe(
			"A robot is listed twice"
		);
		expect(
			await refused(reportBody([{ ...rapidFire, destroyed: 0, seen: 0 }]))
		).toBe("Robot entry reports nothing");
		expect(
			await refused(
				reportBody([
					robot("Tank", "boss-tank", { class: "tank", icon: "tank" }),
				])
			)
		).toBe("A Tank is logged as the tank");
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a report sent too far from the API's clock is refused", async () => {
		const body = reportBody([rapidFire]);
		setSystemTime(new Date(clock + 300_001));
		const late = await postReport(body);
		expect(late.status).toBe(409);
		setSystemTime(new Date(clock - 300_001));
		expect((await postReport(body)).status).toBe(409);
		expect(database.documents("renown_robot_log")).toHaveLength(0);
	});

	test("a first report starts the log and the catalog", async () => {
		const body = reportBody([rapidFire, champ], { missionId: "mvm_decoy" });
		const answer = await postReport(body);
		expect(answer.status).toBe(202);
		expect(answer.response.headers.get("cache-control")).toBe("no-store");
		expect(answer.data).toEqual({
			accepted: true,
			discovered: ["Giant Rapid Fire Soldier", "Heavyweight Champ"],
			duplicate: false,
		});
		const firstAt = new Date(clock);
		expect(logRow(ada.steamId, "giant-rapid-fire-soldier")).toEqual({
			_id: `${ada.steamId}:giant-rapid-fire-soldier`,
			boss: false,
			class: "soldier",
			destroyed: 0,
			firstDestroyedAt: null,
			firstMission: "mvm_decoy",
			firstSeenAt: firstAt,
			giant: true,
			icon: "soldier_spammer",
			lastSeenAt: firstAt,
			missions: ["mvm_decoy"],
			name: "Giant Rapid Fire Soldier",
			robotId: "giant-rapid-fire-soldier",
			seen: 2,
			steamId: ada.steamId,
		});
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 3,
			firstDestroyedAt: firstAt,
			seen: 4,
		});
		expect(
			database
				.documents("renown_robots")
				.map((doc) => doc._id)
				.sort()
		).toEqual(["giant-rapid-fire-soldier", "heavyweight-champ"]);
		expect(
			database
				.documents("renown_robots")
				.find((doc) => doc._id === "heavyweight-champ")
		).toEqual({
			_id: "heavyweight-champ",
			boss: false,
			class: "heavy",
			firstSeenAt: firstAt,
			giant: false,
			icon: "heavy_champ",
			lastSeenAt: firstAt,
			missions: ["mvm_decoy"],
			name: "Heavyweight Champ",
		});
		expect(database.documents("renown_robot_batches")).toEqual([
			{ _id: `teufort-01:${ada.steamId}:batch-1`, createdAt: firstAt },
		]);
	});

	test("a later report adds to the counts and keeps the first identity", async () => {
		await report([rapidFire], { missionId: "mvm_decoy" });
		const firstAt = new Date(clock);
		const answer = await report(
			[{ ...rapidFire, destroyed: 1, icon: "soldier_crit", seen: 5 }, champ],
			{ missionId: "mvm_coaltown_intermediate", serverId: "expeditions-01" }
		);
		const secondAt = new Date(clock);
		expect(answer.discovered).toEqual(["Heavyweight Champ"]);
		expect(logRow(ada.steamId, "giant-rapid-fire-soldier")).toMatchObject({
			destroyed: 1,
			firstDestroyedAt: secondAt,
			firstMission: "mvm_decoy",
			firstSeenAt: firstAt,
			icon: "soldier_spammer",
			lastSeenAt: secondAt,
			missions: ["mvm_decoy", "mvm_coaltown_intermediate"],
			seen: 7,
		});
		expect(
			database
				.documents("renown_robots")
				.find((doc) => doc._id === "giant-rapid-fire-soldier")
		).toMatchObject({
			firstSeenAt: firstAt,
			icon: "soldier_spammer",
			lastSeenAt: secondAt,
			missions: ["mvm_decoy", "mvm_coaltown_intermediate"],
		});
		// Another merc meeting the same robot discovers it for themselves.
		const other = await report([rapidFire], { steamId: ben.steamId });
		expect(other.discovered).toEqual(["Giant Rapid Fire Soldier"]);
		expect(database.documents("renown_robots")).toHaveLength(2);
	});

	test("the same batch sent twice is counted once", async () => {
		const body = reportBody([champ]);
		expect((await postReport(body)).status).toBe(202);
		const again = await postReport(body);
		expect(again.status).toBe(200);
		expect(again.data).toEqual({
			accepted: true,
			discovered: [],
			duplicate: true,
		});
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 3,
			seen: 4,
		});
		// The same batch name from another merc is another report.
		expect((await postReport({ ...body, steamId: ben.steamId })).status).toBe(
			202
		);
	});

	test("the first kill is dated once", async () => {
		await report([{ ...champ, destroyed: 0 }]);
		expect(logRow(ada.steamId, "heavyweight-champ")?.firstDestroyedAt).toBe(
			null
		);
		await report([champ]);
		const killedAt = new Date(clock);
		await report([champ]);
		await report([{ ...champ, destroyed: 0 }]);
		expect(logRow(ada.steamId, "heavyweight-champ")).toMatchObject({
			destroyed: 6,
			firstDestroyedAt: killedAt,
			seen: 16,
		});
	});

	test("an unnamed robot is its class, and the Tank is the tank", async () => {
		const scout = robot("Scout", "scout", { class: "scout", icon: "scout" });
		const unnamed = robot("TFBot", "medic", { class: "medic", icon: "medic" });
		const tank = robot("Tank", "tank", {
			boss: true,
			class: "tank",
			destroyed: 1,
			icon: "tank",
		});
		const answer = await report([scout, unnamed, tank]);
		expect(answer.discovered).toEqual(["Scout", "Medic", "Tank"]);
		expect(logRow(ada.steamId, "scout")).toMatchObject({
			class: "scout",
			name: "Scout",
		});
		expect(logRow(ada.steamId, "medic")).toMatchObject({
			class: "medic",
			name: "Medic",
		});
		expect(logRow(ada.steamId, "tank")).toMatchObject({
			boss: true,
			class: "tank",
			destroyed: 1,
			name: "Tank",
		});
	});

	test("discovered names at most eight robots", async () => {
		const robots = Array.from({ length: 10 }, (_, index) =>
			robot(`Example Robot ${index}`, `example-robot-${index}`)
		);
		const answer = await report(robots);
		expect(answer.discovered).toHaveLength(8);
		expect(answer.discovered[0]).toBe("Example Robot 0");
		expect(database.documents("renown_robot_log")).toHaveLength(10);
	});

	test("a report that could not be stored can be sent again", async () => {
		const body = reportBody([champ]);
		catalogDown = true;
		expect((await postReport(body)).status).toBe(503);
		expect(database.documents("renown_robot_batches")).toHaveLength(0);
		catalogDown = false;
		expect((await postReport(body)).status).toBe(202);
		expect(database.documents("renown_robot_batches")).toHaveLength(1);
	});
});

describe("Reading the robot log", () => {
	test("a guest has no own log", async () => {
		const response = await request("/api/renown/robots");
		expect(response.status).toBe(401);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc with no linked Steam ID has an empty log", async () => {
		authSession = { user: { id: cy.id, name: cy.name } };
		const { data, response } = await getJson<RobotLog>("/api/renown/robots");
		expect(data).toEqual({
			robots: [],
			steamId: null,
			totals: { destroyed: 0, kindsDestroyed: 0, kindsSeen: 0, seen: 0 },
		});
		expect(response.headers.get("cache-control")).toBe("private, no-store");
	});

	test("a merc reads their own log, oldest robot first", async () => {
		await report([champ]);
		const champAt = new Date(clock).toISOString();
		await report([rapidFire, { ...champ, destroyed: 0, seen: 1 }], {
			missionId: "mvm_mannworks",
		});
		const rapidAt = new Date(clock).toISOString();
		await report([rapidFire], { steamId: ben.steamId });

		authSession = { user: { id: ada.id, name: ada.name } };
		const { data, response } = await getJson<RobotLog>("/api/renown/robots");
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(data.steamId).toBe(ada.steamId);
		expect(data.totals).toEqual({
			destroyed: 3,
			kindsDestroyed: 1,
			kindsSeen: 2,
			seen: 7,
		});
		expect(data.robots).toEqual([
			{
				boss: false,
				class: "heavy",
				destroyed: 3,
				firstDestroyedAt: champAt,
				firstMission: "mvm_decoy",
				firstSeenAt: champAt,
				giant: false,
				icon: "heavy_champ",
				id: "heavyweight-champ",
				lastSeenAt: rapidAt,
				missions: ["mvm_decoy", "mvm_mannworks"],
				name: "Heavyweight Champ",
				seen: 5,
			},
			{
				boss: false,
				class: "soldier",
				destroyed: 0,
				firstDestroyedAt: null,
				firstMission: "mvm_mannworks",
				firstSeenAt: rapidAt,
				giant: true,
				icon: "soldier_spammer",
				id: "giant-rapid-fire-soldier",
				lastSeenAt: rapidAt,
				missions: ["mvm_mannworks"],
				name: "Giant Rapid Fire Soldier",
				seen: 2,
			},
		]);
	});

	test("anybody reads a merc's log", async () => {
		await report([champ]);
		const { data, response } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.steamId).toBe(ada.steamId);
		expect(data.robots.map((entry) => entry.id)).toEqual(["heavyweight-champ"]);

		const unknown = await getJson<RobotLog>(
			"/api/renown/robots/player/76561198000003999"
		);
		expect(unknown.data).toEqual({
			robots: [],
			steamId: "76561198000003999",
			totals: { destroyed: 0, kindsDestroyed: 0, kindsSeen: 0, seen: 0 },
		});
		expect(
			(await request("/api/renown/robots/player/not-a-steam-id")).status
		).toBe(400);
	});

	test("a stored robot with broken fields does not break the log", async () => {
		const at = new Date(START);
		database.seed("renown_robot_log", [
			{
				_id: `${ada.steamId}:example-robot`,
				class: "pyro",
				destroyed: "many",
				firstSeenAt: at,
				missions: ["mvm_decoy", 7],
				robotId: "example-robot",
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:no-class`,
				class: "civilian",
				firstSeenAt: at,
				robotId: "no-class",
				steamId: ada.steamId,
			},
			{
				_id: `${ada.steamId}:no-date`,
				class: "pyro",
				robotId: "no-date",
				steamId: ada.steamId,
			},
		]);
		const { data } = await getJson<RobotLog>(
			`/api/renown/robots/player/${ada.steamId}`
		);
		expect(data.robots).toEqual([
			{
				boss: false,
				class: "pyro",
				destroyed: 0,
				firstDestroyedAt: null,
				firstMission: "mvm_decoy",
				firstSeenAt: at.toISOString(),
				giant: false,
				icon: "",
				id: "example-robot",
				lastSeenAt: at.toISOString(),
				missions: ["mvm_decoy"],
				name: "Pyro",
				seen: 0,
			},
		]);
	});

	test("the catalog lists every robot anybody has met, by id", async () => {
		await report([rapidFire, champ]);
		await report([robot("Tank", "tank", { class: "tank", icon: "tank" })], {
			steamId: ben.steamId,
		});
		database.seed("renown_robots", [
			...database.documents("renown_robots"),
			{ _id: "broken-robot", class: 3 },
		]);
		const { data, response } = await getJson<RobotCatalog>(
			"/api/renown/robots/catalog"
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.robots.map((entry) => entry.id)).toEqual([
			"giant-rapid-fire-soldier",
			"heavyweight-champ",
			"tank",
		]);
		expect(data.robots[2]).toEqual({
			boss: false,
			class: "tank",
			giant: false,
			icon: "tank",
			id: "tank",
			missions: ["mvm_decoy"],
			name: "Tank",
		});
	});
});
