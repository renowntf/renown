import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";
import { type RecruitDrive, recruitXp } from "@renown/game-data";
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

const DAY = 86_400_000;
const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;
let sequence = 0;

/** Example accounts only. */
const ada = {
	id: "drive-merc-1",
	name: "Example Sergeant",
	steamId: "76561198000009001",
};
const ben = { id: "drive-merc-2", name: "Example Friend" };
const cy = {
	id: "drive-merc-3",
	name: "Example Steam Friend",
	steamId: "76561198000009003",
};

const baseXp = syncXp(0);

function setDay(offset: number) {
	clock = START + offset * DAY;
	setSystemTime(new Date(clock));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

function as(user: { id: string; name: string } | null) {
	authSession = user ? { user: { id: user.id, name: user.name } } : null;
}

async function post(path: string, body: unknown): Promise<Response> {
	return request(path, {
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
		method: "POST",
	});
}

async function drive(): Promise<RecruitDrive> {
	const response = await request("/api/renown/enlistment/drive");
	expect(response.status).toBe(200);
	return (await response.json()) as RecruitDrive;
}

async function report(action: string): Promise<RecruitDrive> {
	const response = await post("/api/renown/enlistment/drive", { action });
	expect(response.status).toBe(200);
	return (await response.json()) as RecruitDrive;
}

async function enlist(body: Record<string, unknown> = {}) {
	const response = await post("/api/renown/enlistment", body);
	expect(response.status).toBe(200);
}

async function sync(steamId: string) {
	sequence += 1;
	clock += 60_000;
	setSystemTime(new Date(clock));
	const response = await request("/api/renown/server-sync", {
		body: JSON.stringify({
			contracts: [],
			map: "mvm_decoy",
			mode: "rift",
			sequence,
			serverId: "teufort-01",
			stats: {},
			steamId,
			syncedAt: new Date(clock).toISOString(),
			xp: baseXp,
		}),
		headers: {
			authorization: `Bearer ${syncToken}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
	expect(response.status).toBe(202);
	return ((await response.json()) as { recruitDrive?: unknown }).recruitDrive;
}

beforeEach(() => {
	database.clear();
	as(null);
	sequence = 0;
	setDay(0);
	testEnv.RENOWN_PLAY = "closed";
	database.seed("account", [
		{ accountId: ada.steamId, providerId: "steam", userId: ada.id },
		{ accountId: cy.steamId, providerId: "steam", userId: cy.id },
	]);
});

afterAll(() => {
	testEnv.RENOWN_PLAY = "open";
	setSystemTime();
});

describe("Recruitment drive", () => {
	test("only an enlisted merc has a drive, with a code and the enlist order done", async () => {
		as(ada);
		expect((await request("/api/renown/enlistment/drive")).status).toBe(404);
		await enlist({ email: "ada@example.com", region: "eu" });
		const first = await drive();
		// The link is named after the merc: renown.tf/join/example-sergeant.
		expect(first.referrals.code).toBe("example-sergeant");
		expect([...first.done].sort()).toEqual([
			"enlist",
			"notice",
			"region",
			"steam",
		]);
		expect(first.checkIns).toEqual({
			best: 0,
			streak: 0,
			today: false,
			total: 0,
		});
		// The code stays the same.
		expect((await drive()).referrals.code).toBe(first.referrals.code);
		as(null);
		expect((await request("/api/renown/enlistment/drive")).status).toBe(401);
	});

	test("one check-in a day, a streak that breaks, and the best streak kept", async () => {
		as(ada);
		await enlist();
		expect((await report("check-in")).checkIns).toEqual({
			best: 1,
			streak: 1,
			today: true,
			total: 1,
		});
		// Twice in a day counts once.
		expect((await report("check-in")).checkIns.total).toBe(1);
		setDay(1);
		expect((await drive()).checkIns.today).toBe(false);
		expect((await report("check-in")).checkIns).toEqual({
			best: 2,
			streak: 2,
			today: true,
			total: 2,
		});
		setDay(3);
		// A missed day breaks the streak; the best stays.
		expect((await drive()).checkIns).toEqual({
			best: 2,
			streak: 0,
			today: false,
			total: 2,
		});
		const after = await report("check-in");
		expect(after.checkIns).toEqual({
			best: 2,
			streak: 1,
			today: true,
			total: 3,
		});
		expect(recruitXp(after)).toBe(250 + 250 + 3 * 50);
	});

	test("a call-up link credits the friend once, and Steam counts again", async () => {
		as(ada);
		await enlist();
		const code = (await drive()).referrals.code;
		as(ben);
		await enlist({ referredBy: code.toLowerCase() });
		as(cy);
		await enlist({ referredBy: code });
		as(ada);
		expect((await drive()).referrals).toMatchObject({ enlisted: 2, steam: 1 });
		// Enlisting again with the code, or with an unknown one, adds nothing.
		as(ben);
		await enlist({ referredBy: code });
		as({ id: "drive-merc-4", name: "Example Stranger" });
		await enlist({ referredBy: "NOSUCHCODE" });
		as(ada);
		const sergeant = await drive();
		expect(sergeant.referrals).toMatchObject({ enlisted: 2, steam: 1 });
		// Ada's own code on her own (existing) enlistment does nothing either.
		await enlist({ referredBy: code });
		expect((await drive()).referrals.enlisted).toBe(2);
		expect(
			database
				.documents("renown_enlistments")
				.find((doc) => doc._id === "drive-merc-4")?.referredBy
		).toBeNull();
	});

	test("named links: a clash gets -2, reserved and too-short names get a code", async () => {
		const twin = { id: "drive-merc-5", name: "example sergeant!" };
		const official = { id: "drive-merc-6", name: "Renown" };
		const short = { id: "drive-merc-7", name: "Æ" };
		as(ada);
		await enlist();
		expect((await drive()).referrals.code).toBe("example-sergeant");
		as(twin);
		await enlist();
		expect((await drive()).referrals.code).toBe("example-sergeant-2");
		as(official);
		await enlist();
		expect((await drive()).referrals.code).toMatch(/^[A-Z2-9]{8}$/);
		as(short);
		await enlist();
		const code = (await drive()).referrals.code;
		expect(code).toMatch(/^[A-Z2-9]{8}$/);
		// A handle is read in any case; the twin's and the code both credit.
		as(ben);
		await enlist({ referredBy: "Example-Sergeant-2" });
		as(cy);
		await enlist({ referredBy: code.toLowerCase() });
		as(twin);
		expect((await drive()).referrals.enlisted).toBe(1);
		as(short);
		expect((await drive()).referrals.enlisted).toBe(1);
	});

	test("a link made before names existed still credits its merc", async () => {
		as(ada);
		await enlist();
		// An older enlistment: a code and no handle yet.
		database.seed(
			"renown_enlistments",
			database
				.documents("renown_enlistments")
				.map((doc) =>
					doc._id === ada.id ? { ...doc, callUpCode: "OLDCODE9" } : doc
				)
		);
		as(ben);
		await enlist({ referredBy: "OLDCODE9" });
		as(ada);
		const standing = await drive();
		expect(standing.referrals.enlisted).toBe(1);
		// The new link is the name; the old code keeps working.
		expect(standing.referrals.code).toBe("example-sergeant");
		as(cy);
		await enlist({ referredBy: "oldcode9" });
		as(ada);
		expect((await drive()).referrals.enlisted).toBe(2);
	});

	test("a call-up link's preview names its sender, and only that", async () => {
		as(ada);
		await enlist({ email: "ada@example.com", region: "eu" });
		await drive();
		as(null);
		const response = await request("/api/renown/call-up/Example-Sergeant");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(await response.json()).toEqual({
			name: "Example Sergeant",
			number: 1,
		});
		expect((await request("/api/renown/call-up/nobody-here")).status).toBe(404);
		expect((await request("/api/renown/call-up/no%20spaces")).status).toBe(400);
	});

	test("handles are plain lower-case letters, digits and dashes", async () => {
		const { callUpHandleBase } = await import("./recruit-drive");
		expect(callUpHandleBase("Jia Wei")).toBe("jia-wei");
		expect(callUpHandleBase("  Über   Medic!! ")).toBe("uber-medic");
		expect(callUpHandleBase("[TF2] Heavy_Weapons_Guy")).toBe(
			"tf2-heavy-weapons-guy"
		);
		expect(callUpHandleBase("日本語")).toBeNull();
		expect(callUpHandleBase("ab")).toBeNull();
		expect(callUpHandleBase("Mann Co")).toBeNull();
		expect(callUpHandleBase("a".repeat(40))).toBe("a".repeat(24));
		expect(callUpHandleBase("abcdefghijklmnopqrstuvw x")).toBe(
			"abcdefghijklmnopqrstuvw"
		);
	});

	test("the site claims only the call-up and the briefing", async () => {
		as(ben);
		await enlist();
		expect((await report("call-up")).done).toContain("call-up");
		expect((await report("season-update")).done).toContain("season-update");
		for (const action of ["steam", "region", "enlist", "nonsense"]) {
			expect(
				(await post("/api/renown/enlistment/drive", { action })).status
			).toBe(400);
		}
		expect((await drive()).done).not.toContain("steam");
	});

	test("on opening day the drive closes and the first sync pays it once", async () => {
		as(ada);
		await enlist();
		await report("check-in");
		const code = (await drive()).referrals.code;
		as(cy);
		await enlist({ referredBy: code });
		as(ada);
		const earned = recruitXp(await drive());
		testEnv.RENOWN_PLAY = "open";
		expect(
			(await post("/api/renown/enlistment/drive", { action: "check-in" }))
				.status
		).toBe(409);
		const paid = (await sync(ada.steamId)) as { rewards: string[]; xp: number };
		expect(paid.xp).toBe(earned);
		expect(paid.rewards).toContain("Founding Merc");
		expect(paid.rewards).toContain("Recruiter");
		expect(await sync(ada.steamId)).toBeNull();
		// A Steam account that never enlisted gets nothing.
		expect(await sync("76561198000009999")).toBeNull();
	});

	test("early rewards show live, freeze on opening day, and are public", async () => {
		as(ada);
		await enlist();
		type Standing = RecruitDrive & {
			earlyRewards: string[];
			payout: { paidAt: string; xp: number } | null;
		};
		const before = (await drive()) as Standing;
		expect(before.earlyRewards).toEqual([
			"founding-merc",
			"recruit-plate",
			"day-one-ready",
		]);
		expect(before.payout).toBeNull();
		const code = before.referrals.code;
		as(ben);
		await enlist({ referredBy: code });
		as(ada);
		expect(((await drive()) as Standing).earlyRewards).toContain("recruiter");
		testEnv.RENOWN_PLAY = "open";
		const paid = (await sync(ada.steamId)) as { xp: number };
		const after = (await drive()) as Standing;
		expect(after.payout?.xp).toBe(paid.xp);
		expect(after.payout?.paidAt).toBe(new Date(clock).toISOString());
		// Frozen: a friend enlisting after opening day changes nothing.
		as(cy);
		await enlist({ referredBy: code });
		as(ada);
		expect(((await drive()) as Standing).earlyRewards).toEqual(
			after.earlyRewards
		);
		as(null);
		const open = await request(
			`/api/renown/early-rewards/player/${ada.steamId}`
		);
		expect(open.status).toBe(200);
		const shelf = (await open.json()) as {
			rewards: { id: string; label: string }[];
		};
		expect(shelf.rewards.map((r) => r.label)).toContain("Founding Merc");
		const stranger = await request(
			"/api/renown/early-rewards/player/76561198000009999"
		);
		expect(((await stranger.json()) as { rewards: unknown[] }).rewards).toEqual(
			[]
		);
		expect(
			(await request("/api/renown/early-rewards/player/nope")).status
		).toBe(400);
	});
});
