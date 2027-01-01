import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	test,
} from "bun:test";
import { HONOR_RULES, HONORS_PATH, type HonorsAnswer } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	database,
	downCollections,
	makePayload,
	postJson,
	realFetch,
	request,
	resetRouteInvariants,
	syncToken,
	testEnv,
	useRenownRoutes,
} from "./renown-routes-harness";

// Daily honours and region Warlords: named once per UTC day from the run rows
// and the birthday cake, answered at GET /api/renown/honors and in the merc's
// sync. Example data only: the mercs, servers and runs are made up.

useRenownRoutes();
const { forgetHonors, HONOR_DAYS, settleHonors } = await import(
	"./honors-store"
);

const DAY = "2026-11-19";
const NOON = Date.parse(`${DAY}T12:00:00.000Z`);
const NEXT = Date.parse("2026-11-20T00:10:00.000Z");
const DAY_MS = 86_400_000;
const merc = (index: number) => `7656119800000010${index}`;
const db = database as unknown as Db;
const keptKey = testEnv.STEAM_API_KEY;

let runs = 0;
function run(index: number, extra: Record<string, unknown> = {}) {
	runs += 1;
	return {
		displayName: `Example Merc ${index}`,
		healing: 0,
		mode: "rift",
		robots: 10 + index,
		runId: `example-honor-run-${runs}`,
		scoreboard: { points: 100 * (index + 1) },
		serverId: "teufort-01",
		steamId: merc(index),
		syncedAt: new Date(NOON),
		...extra,
	};
}

/** Six mercs on a server in Europe; merc 5 has the most of everything. */
function seedFullDay(more: readonly Record<string, unknown>[] = []) {
	database.seed("renown_server_heartbeats", [
		{ location: "nbg1", serverId: "teufort-01", syncedAt: new Date(NOON) },
	]);
	database.seed("renown_run_sessions", [
		...[0, 1, 2, 3, 4, 5].map((index) => run(index)),
		...more,
	]);
}

function ban(index: number) {
	database.seed("renown_staff_bans", [
		{
			_id: merc(index),
			at: new Date(NOON),
			by: { name: "Example Staff", steamId: merc(9) },
			expiresAt: null,
			name: `Example Merc ${index}`,
			reason: "Example",
			servers: ["all"],
			source: "staff",
			steamId: merc(index),
		},
	]);
}

async function honors(): Promise<HonorsAnswer> {
	const response = await request(HONORS_PATH);
	expect(response.status).toBe(200);
	return (await response.json()) as HonorsAnswer;
}

const held = (answer: HonorsAnswer) =>
	Object.fromEntries(
		answer.holders.map((holder) => [holder.honorId, holder.steamId])
	);

async function syncHonors(steamId: string, sequence = 1): Promise<unknown> {
	const response = await postJson(
		"/api/renown/server-sync",
		makePayload({ sequence, steamId }),
		{ authorization: `Bearer ${syncToken}` }
	);
	expect(response.status).toBe(202);
	return ((await response.json()) as { honors: unknown }).honors;
}

describe("Daily honours", () => {
	beforeEach(() => {
		resetRouteInvariants();
		forgetHonors();
		setSystemTime(new Date(NEXT));
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
		testEnv.STEAM_API_KEY = keptKey;
	});

	afterAll(() => {
		setSystemTime();
	});

	test("nothing played: no titles", async () => {
		const answer = await honors();
		expect(answer.holders).toEqual([]);
		expect(answer.xpPercent).toBe(HONOR_RULES.xpPercent);
	});

	test("a run a cheat was used in holds no title", async () => {
		seedFullDay([
			run(0, { invalid: true, robots: 9000, scoreboard: { points: 90_000 } }),
		]);
		expect(held(await honors())).toEqual({
			"scrap-king": merc(5),
			"warlord-eu-central": merc(5),
		});
	});

	test("names the day's best, and the region's Warlord", async () => {
		seedFullDay();
		const answer = await honors();
		expect(answer.day).toBe(DAY);
		expect(answer.endsAt).toBe("2026-11-21T00:10:00.000Z");
		expect(held(answer)).toEqual({
			"scrap-king": merc(5),
			"warlord-eu-central": merc(5),
		});
	});

	test("a holder shows by their Steam name, not the reported number (#1094)", async () => {
		testEnv.STEAM_API_KEY = "0123456789abcdef0123456789abcdef";
		globalThis.fetch = (() =>
			Promise.resolve(
				Response.json({
					response: { players: [{ personaname: "Fay", steamid: merc(5) }] },
				})
			)) as unknown as typeof fetch;
		database.seed("renown_run_sessions", [
			...[0, 1, 2, 3, 4].map((index) => run(index)),
			run(5, { displayName: "Steam 000105" }),
		]);
		expect(
			(await honors()).holders.map((holder) => holder.displayName)
		).toEqual(["Fay"]);
	});

	test("a server without a location names a Warlord by its honour region", async () => {
		seedFullDay();
		database.seed("renown_server_heartbeats", [
			{
				honorRegion: "ap-southeast",
				location: null,
				serverId: "teufort-01",
				syncedAt: new Date(NOON),
			},
		]);
		expect(held(await honors())).toEqual({
			"scrap-king": merc(5),
			"warlord-ap-southeast": merc(5),
		});
	});

	test("counts birthday gifts and the waves of one Expedition", async () => {
		seedFullDay([
			run(1, { mode: "expedition", robots: 0, wavesCompleted: [1, 2, 3] }),
		]);
		database.seed("renown_birthday_cake", [
			{
				_id: "example-slice-1",
				at: new Date(NOON),
				fromName: "Example Giver",
				fromSteamId: merc(2),
				toSteamId: merc(3),
				year: 2026,
			},
		]);
		const answer = await honors();
		expect(held(answer)["most-gifted"]).toBe(merc(2));
		expect(held(answer)["last-mann-standing"]).toBe(merc(1));
	});

	test("too few mercs: no titles", async () => {
		database.seed("renown_run_sessions", [run(0), run(1)]);
		expect((await honors()).holders).toEqual([]);
	});

	test("the day is not over until its last reports are in", async () => {
		seedFullDay();
		setSystemTime(new Date(NEXT - 1));
		await honors();
		expect(
			database.documents(HONOR_DAYS).map((document) => document._id)
		).toEqual(["2026-11-18"]);
	});

	test("run twice, or after a restart, a day keeps its first result", async () => {
		seedFullDay();
		const now = new Date(NEXT);
		expect(await settleHonors(db, HONOR_RULES, now)).toHaveLength(1);
		const first = structuredClone(database.documents(HONOR_DAYS));
		database.seed("renown_run_sessions", [run(0, { robots: 9999 })]);
		forgetHonors();
		expect(await settleHonors(db, HONOR_RULES, now)).toEqual([]);
		await honors();
		expect(database.documents(HONOR_DAYS)).toEqual(first);
	});

	test("a failed read writes nothing, and the next try names the day", async () => {
		seedFullDay();
		downCollections.add("renown_run_sessions");
		expect((await honors()).holders).toEqual([]);
		expect(database.documents(HONOR_DAYS)).toEqual([]);
		downCollections.clear();
		setSystemTime(new Date(NEXT + 61_000));
		expect(held(await honors())["scrap-king"]).toBe(merc(5));
	});

	test("a Warlord stays over quiet days, a daily honour does not", async () => {
		seedFullDay();
		await honors();
		setSystemTime(new Date(NEXT + 2 * DAY_MS));
		const answer = await honors();
		expect(answer.day).toBe("2026-11-21");
		expect(held(answer)).toEqual({ "warlord-eu-central": merc(5) });
		expect(database.documents(HONOR_DAYS)).toHaveLength(3);
	});

	test("a banned merc wins nothing, and a banned Warlord is out", async () => {
		seedFullDay([run(6)]);
		ban(6);
		expect(held(await honors())).toEqual({
			"scrap-king": merc(5),
			"warlord-eu-central": merc(5),
		});
		ban(5);
		setSystemTime(new Date(NEXT + DAY_MS));
		const answer = await honors();
		expect(answer.day).toBe("2026-11-20");
		expect(answer.holders).toEqual([]);
	});

	test("a sync tells the game server the title and the percent", async () => {
		seedFullDay();
		expect(await syncHonors(merc(5))).toEqual({
			percent: HONOR_RULES.xpCapPercent,
			title: "Europe Warlord",
		});
		expect(await syncHonors(merc(0))).toEqual({ percent: 0, title: "" });
	});

	test("Admin can switch honours off", async () => {
		seedFullDay();
		await settleHonors(db, HONOR_RULES, new Date(NEXT));
		database.seed("renown_game_config", [
			{ _id: "current", tunables: { honors: { enabled: false } } },
		]);
		expect((await honors()).holders).toEqual([]);
		expect(await syncHonors(merc(5))).toEqual({ percent: 0, title: "" });
	});

	test("answers 503 while the honours cannot be read", async () => {
		downCollections.add(HONOR_DAYS);
		expect((await request(HONORS_PATH)).status).toBe(503);
	});
});
