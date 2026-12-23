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
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	type Tentpole,
} from "@renown/game-data";

import { CLIENT_IP_HEADER } from "./lib/client-ip";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";

// Example data only: the dates, IPs and counts below are made up.

interface AuthSession {
	user: { id: string; name: string; role?: string };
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

// Automated seasons from 1 Aug 2026 (Season 0): 20 Nov 2026 is in Season 3,
// 3 Dec 2026 is in the first week of Season 4 and of Smissmas 2026.
const NOVEMBER = Date.parse("2026-11-20T12:00:00.000Z");
const DECEMBER = Date.parse("2026-12-03T12:00:00.000Z");
const CLICKS = "renown_xpromo_clicks";

let ipCounter = 0;
/** A fresh limiter key per test, so earlier tests never spend its budget. */
let ip = "203.0.113.1";

function setClock(ms: number) {
	setSystemTime(new Date(ms));
}

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

/**
 * Saves a season config. The season is spelled out here rather than taken
 * from DEFAULT_SEASON, so these tests do not move when the shipped default
 * season changes.
 */
async function useSeason(season: Partial<typeof DEFAULT_SEASON>) {
	await database.collection("renown_game_config").insertOne({
		...DEFAULT_ADMIN_CONFIG,
		_id: "current",
		season: { ...DEFAULT_SEASON, ...season },
	});
}

/** A monthly chain from Season 0 on 1 Aug 2026. */
async function useAutomatedSeasons() {
	await useSeason({
		endDate: null,
		id: "season-0",
		label: "Season 0",
		mode: "automated",
		number: 0,
		startDate: "2026-08-01",
	});
}

async function tentpoleIds(): Promise<string[]> {
	const response = await request("/api/renown/tentpoles");
	expect(response.status).toBe(200);
	const data = (await response.json()) as { tentpoles: Tentpole[] };
	return data.tentpoles.map((tentpole) => tentpole.id);
}

interface PromoAnswer {
	promo: {
		body: string;
		campaign: string;
		cta: string;
		headline: string;
		loud: boolean;
		url: string;
	} | null;
}

async function promo(surface: string): Promise<PromoAnswer["promo"]> {
	const response = await request(`/api/renown/tentpoles?surface=${surface}`);
	expect(response.status).toBe(200);
	return ((await response.json()) as PromoAnswer).promo;
}

function click(body: unknown, contentType = "text/plain;charset=UTF-8") {
	return request("/api/renown/xpromo/click", {
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers: { "content-type": contentType, [CLIENT_IP_HEADER]: ip },
		method: "POST",
	});
}

beforeEach(() => {
	database.clear();
	authSession = null;
	ipCounter += 1;
	ip = `203.0.113.${ipCounter}`;
	setClock(DECEMBER);
});

afterAll(() => {
	setSystemTime();
});

describe("GET /api/renown/tentpoles", () => {
	test("lists the fixed tentpoles and the season starts, cached for five minutes", async () => {
		await useAutomatedSeasons();
		const response = await request("/api/renown/tentpoles");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("public, max-age=300");
		const { tentpoles } = (await response.json()) as { tentpoles: Tentpole[] };
		const ids = tentpoles.map((tentpole) => tentpole.id);
		expect(ids).toContain("smissmas-2026");
		expect(ids).toContain("renown-opening-day");
		// Season 4 started on 1 Dec: still in its first week. Then the next two.
		expect(ids.filter((id) => id.startsWith("season-"))).toEqual([
			"season-4-start",
			"season-5-start",
			"season-6-start",
		]);
		const season4 = tentpoles.find(
			(tentpole) => tentpole.id === "season-4-start"
		);
		expect(season4?.start).toBe("2026-12-01");
		expect(season4?.end).toBe("2026-12-07");
	});

	test("a season past its first week is left out", async () => {
		await useAutomatedSeasons();
		setClock(NOVEMBER);
		const seasons = (await tentpoleIds()).filter((id) =>
			id.startsWith("season-")
		);
		expect(seasons).toEqual(["season-4-start", "season-5-start"]);
	});

	test("manual mode gives only the current season", async () => {
		await useSeason({
			endDate: null,
			id: "season-2",
			label: "Season 2",
			mode: "manual",
			number: 2,
			startDate: "2026-11-30",
		});
		const seasons = (await tentpoleIds()).filter((id) =>
			id.startsWith("season-")
		);
		expect(seasons).toEqual(["season-2-start"]);
	});

	test("manual mode with an old season start lists no season entry", async () => {
		await useSeason({
			endDate: null,
			id: "season-0",
			label: "Season 0",
			mode: "manual",
			number: 0,
			startDate: "2026-08-01",
		});
		const seasons = (await tentpoleIds()).filter((id) =>
			id.startsWith("season-")
		);
		expect(seasons).toEqual([]);
	});

	test("a launch season with its own end date runs into the monthly chain", async () => {
		await useSeason({
			endDate: "2027-01-15",
			id: "season-1",
			label: "Season 1",
			mode: "automated",
			number: 1,
			startDate: "2026-12-01",
		});
		const response = await request("/api/renown/tentpoles");
		const { tentpoles } = (await response.json()) as { tentpoles: Tentpole[] };
		const seasons = tentpoles.filter((tentpole) =>
			tentpole.id.startsWith("season-")
		);
		expect(
			seasons.map((tentpole) => [tentpole.id, tentpole.start, tentpole.end])
		).toEqual([
			["season-1-start", "2026-12-01", "2026-12-07"],
			["season-2-start", "2027-01-16", "2027-01-22"],
			["season-3-start", "2027-02-16", "2027-02-22"],
		]);
		// Smissmas and Season 1 start the same day: the fixed entry comes first.
		expect((await promo("renown-chat"))?.campaign).toBe("smissmas-2026");
		expect((await promo("renown-banner"))?.campaign).toBe("smissmas-2026");
	});

	test("the season copy carries the season label", async () => {
		await useAutomatedSeasons();
		setClock(Date.parse("2027-02-02T12:00:00.000Z"));
		const chat = await promo("renown-chat");
		expect(chat?.campaign).toBe("season-6-start");
		expect(chat?.loud).toBe(true);
		expect(chat?.headline).toContain("Season 6");
		expect(chat?.url).toContain("utm_campaign=season-6-start");
	});

	test("?surface resolves the live tentpole with a tagged URL", async () => {
		await useAutomatedSeasons();
		const chat = await promo("renown-chat");
		expect(chat?.campaign).toBe("smissmas-2026");
		expect(chat?.loud).toBe(true);
		expect(chat?.headline).toBe("A server for Smissmas");
		const url = new URL(chat?.url ?? "");
		expect(url.origin).toBe("https://alchemy.titan.tf");
		expect(url.searchParams.get("utm_source")).toBe("renown");
		expect(url.searchParams.get("utm_medium")).toBe("renown-chat");
		expect(url.searchParams.get("utm_campaign")).toBe("smissmas-2026");

		const panel = await promo("alchemy-tf2-panel");
		expect(panel?.campaign).toBe("smissmas-2026");
		expect(panel?.url).toContain("https://renown.tf/play?");
		expect(panel?.url).toContain("utm_source=alchemy");
	});

	test("?surface falls back to evergreen, or null for a banner", async () => {
		await useAutomatedSeasons();
		setClock(NOVEMBER);
		const footer = await promo("renown-footer");
		expect(footer?.campaign).toBe("evergreen");
		expect(footer?.loud).toBe(false);
		expect(await promo("renown-banner")).toBeNull();
	});

	test("an unknown surface is refused", async () => {
		const response = await request("/api/renown/tentpoles?surface=billboard");
		expect(response.status).toBe(400);
	});
});

describe("POST /api/renown/xpromo/click", () => {
	test("a good click from sendBeacon counts once per day, surface and campaign", async () => {
		expect(
			(await click({ campaign: "smissmas-2026", surface: "renown-chat" }))
				.status
		).toBe(204);
		expect(
			(
				await click(
					{ campaign: "smissmas-2026", surface: "renown-chat" },
					"application/json"
				)
			).status
		).toBe(204);
		expect(
			(await click({ campaign: "evergreen", surface: "renown-footer" })).status
		).toBe(204);
		const rows = database.documents(CLICKS);
		expect(rows).toHaveLength(2);
		const chat = rows.find((row) => row.surface === "renown-chat");
		expect(chat).toEqual({
			campaign: "smissmas-2026",
			count: 2,
			day: "2026-12-03",
			surface: "renown-chat",
		});
	});

	test("season start campaigns are known", async () => {
		expect(
			(await click({ campaign: "season-4-start", surface: "renown-banner" }))
				.status
		).toBe(204);
	});

	test("an unknown surface is refused", async () => {
		const response = await click({
			campaign: "evergreen",
			surface: "billboard",
		});
		expect(response.status).toBe(400);
		expect(database.documents(CLICKS)).toHaveLength(0);
	});

	test("an Alchemy surface is refused", async () => {
		const response = await click({
			campaign: "evergreen",
			surface: "alchemy-tf2-panel",
		});
		expect(response.status).toBe(400);
		expect(database.documents(CLICKS)).toHaveLength(0);
	});

	test("an unknown campaign is refused", async () => {
		const response = await click({
			campaign: "made-up-sale",
			surface: "renown-footer",
		});
		expect(response.status).toBe(400);
		expect(database.documents(CLICKS)).toHaveLength(0);
	});

	test("a body that is not JSON is refused", async () => {
		expect((await click("not json")).status).toBe(400);
		expect(
			(
				await click(
					{ campaign: "evergreen", surface: "renown-footer" },
					"text/html"
				)
			).status
		).toBe(415);
	});

	test("one IP is limited to 30 clicks a minute", async () => {
		for (let index = 0; index < 30; index++) {
			expect(
				(await click({ campaign: "evergreen", surface: "renown-footer" }))
					.status
			).toBe(204);
		}
		const limited = await click({
			campaign: "evergreen",
			surface: "renown-footer",
		});
		expect(limited.status).toBe(429);
		expect(database.documents(CLICKS)[0]?.count).toBe(30);
		setClock(DECEMBER + 61_000);
		expect(
			(await click({ campaign: "evergreen", surface: "renown-footer" })).status
		).toBe(204);
	});
});

describe("GET /api/renown/admin/xpromo", () => {
	test("guests and non-admins are refused", async () => {
		expect((await request("/api/renown/admin/xpromo")).status).toBe(403);
		authSession = { user: { id: "merc-1", name: "Example Merc" } };
		expect((await request("/api/renown/admin/xpromo")).status).toBe(403);
	});

	test("admins get totals per surface and campaign and per day", async () => {
		database.seed(CLICKS, [
			{
				campaign: "smissmas-2026",
				count: 5,
				day: "2026-12-03",
				surface: "renown-chat",
			},
			{
				campaign: "smissmas-2026",
				count: 2,
				day: "2026-12-02",
				surface: "renown-chat",
			},
			{
				campaign: "evergreen",
				count: 4,
				day: "2026-12-02",
				surface: "renown-footer",
			},
			// Older than the window.
			{
				campaign: "evergreen",
				count: 9,
				day: "2026-10-01",
				surface: "renown-footer",
			},
		]);
		authSession = {
			user: { id: "admin-1", name: "Example Admin", role: "admin" },
		};
		const response = await request("/api/renown/admin/xpromo?days=30");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		const data = (await response.json()) as {
			byDay: { clicks: number; day: string }[];
			from: string;
			to: string;
			total: number;
			totals: { campaign: string; clicks: number; surface: string }[];
		};
		expect(data.from).toBe("2026-11-04");
		expect(data.to).toBe("2026-12-03");
		expect(data.total).toBe(11);
		expect(data.totals).toEqual([
			{ campaign: "smissmas-2026", clicks: 7, surface: "renown-chat" },
			{ campaign: "evergreen", clicks: 4, surface: "renown-footer" },
		]);
		expect(data.byDay.map((day) => [day.day, day.clicks])).toEqual([
			["2026-12-03", 5],
			["2026-12-02", 6],
		]);
		expect((await request("/api/renown/admin/xpromo?days=0")).status).toBe(400);
	});
});
