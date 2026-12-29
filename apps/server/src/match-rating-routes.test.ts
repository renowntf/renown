import {
	afterAll,
	beforeEach,
	describe,
	expect,
	mock,
	setSystemTime,
	test,
} from "bun:test";

import type { PublicRatings } from "./routes/match-ratings-public";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { withPassedStep } from "./test-helpers/route-app";

// Example data only: the mercs, servers, stats and dates below are made up.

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

const START = Date.parse("2026-11-20T12:00:00.000Z");
let clock = START;

/** Example data only. */
const steamA = "76561198000011001";
const steamB = "76561198000011002";

async function request(path: string, init?: RequestInit): Promise<Response> {
	return await app.request(new Request(`http://renown.test${path}`, init));
}

function rating(fields: Record<string, unknown> = {}) {
	return {
		completed: true,
		map: "mvm_decoy",
		mission: "mvm_decoy_advanced",
		mode: "rift",
		modifiers: ["x10", "moon_boots"],
		playlist: "blitz",
		rating: "very_good",
		runId: "mvm_decoy-1795000000",
		serverId: "teufort-01",
		steamId: steamA,
		syncedAt: new Date(clock).toISOString(),
		wave: 8,
		...fields,
	};
}

async function rate(body: unknown, token = syncToken): Promise<Response> {
	return request("/api/renown/match-rating", {
		body: JSON.stringify(body),
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
		},
		method: "POST",
	});
}

beforeEach(() => {
	database.clear();
	authSession = null;
	clock = START;
	setSystemTime(new Date(clock));
});

afterAll(() => {
	setSystemTime();
});

describe("End-of-match ratings", () => {
	test("one rating per merc and run; rating again replaces it", async () => {
		expect((await rate(rating())).status).toBe(202);
		expect((await rate(rating({ rating: "bad" }))).status).toBe(202);
		const rows = database.documents("renown_match_ratings");
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			_id: `${steamA}:mvm_decoy-1795000000`,
			modifiers: ["x10"],
			playlist: "blitz",
			rating: "bad",
		});
	});

	test("only known game servers, fresh timestamps and valid ratings", async () => {
		// A wrong token gets the same answer as every game server endpoint.
		expect((await rate(rating(), "wrong-token")).status).toBe(503);
		expect((await rate(rating({ serverId: "intruder-01" }))).status).toBe(403);
		expect((await rate(rating({ rating: "meh" }))).status).toBe(400);
		expect((await rate(rating({ steamId: "nope" }))).status).toBe(400);
		expect(
			(
				await rate(
					rating({ syncedAt: new Date(clock - 3_600_000).toISOString() })
				)
			).status
		).toBe(409);
		expect(database.documents("renown_match_ratings")).toHaveLength(0);
	});

	test("the match and the mission are kept apart", async () => {
		// The game sends the match first, then both.
		await rate(rating({ missionRating: "" }));
		const rows = () => database.documents("renown_match_ratings");
		expect(rows()).toHaveLength(1);
		expect(rows()[0]).toMatchObject({
			missionRating: null,
			rating: "very_good",
		});
		await rate(rating({ missionRating: "bad" }));
		expect(rows()).toHaveLength(1);
		expect(rows()[0]).toMatchObject({
			missionRating: "bad",
			rating: "very_good",
		});
		// A match answer alone never takes the mission answer away.
		await rate(rating({ missionRating: "", rating: "good" }));
		expect(rows()[0]).toMatchObject({ missionRating: "bad", rating: "good" });
		expect((await rate(rating({ missionRating: "meh" }))).status).toBe(400);
	});

	test("a rating from a plugin with one question has no mission answer", async () => {
		await rate(rating());
		const [row] = database.documents("renown_match_ratings");
		expect(row && "missionRating" in row).toBe(false);
	});

	test("the admin summary has both sides; one-question ratings count for both", async () => {
		await rate(rating({ rating: "good" }));
		await rate(rating({ missionRating: "bad", steamId: steamB }));
		await rate(rating({ missionRating: "", runId: "mvm_decoy-1795000200" }));
		authSession = {
			user: { id: "admin-1", name: "Example Admin", role: "admin" },
		};
		const response = await request("/api/renown/admin/match-ratings");
		const summary = (await response.json()) as {
			latest: { missionRating: string | null }[];
			mission: {
				byMission: { key: string; tally: { count: number } }[];
				total: Record<string, number>;
			};
			total: Record<string, number>;
		};
		expect(summary.total).toMatchObject({ count: 3, good: 1, very_good: 2 });
		expect(summary.mission.total).toMatchObject({
			bad: 1,
			count: 2,
			good: 1,
			very_good: 0,
		});
		expect(summary.mission.byMission).toMatchObject([
			{ key: "mvm_decoy_advanced", tally: { count: 2 } },
		]);
		expect(
			summary.latest.map((row) => row.missionRating ?? "none").sort()
		).toEqual(["bad", "good", "none"]);
	});

	test("the admin summary counts by playlist, mission, modifier and outcome", async () => {
		await rate(rating());
		await rate(rating({ steamId: steamB, rating: "good" }));
		await rate(
			rating({
				completed: false,
				mission: "mvm_bigrock_advanced1",
				modifiers: [],
				playlist: "",
				rating: "bad",
				runId: "mvm_bigrock-1795000100",
			})
		);
		expect((await request("/api/renown/admin/match-ratings")).status).toBe(403);
		authSession = {
			user: { id: "admin-1", name: "Example Admin", role: "admin" },
		};
		const response = await request("/api/renown/admin/match-ratings");
		expect(response.status).toBe(200);
		const summary = (await response.json()) as {
			byMission: { key: string; tally: { count: number; score: number } }[];
			byModifier: { key: string; tally: { count: number } }[];
			byOutcome: { key: string; tally: { count: number } }[];
			byPlaylist: { key: string; tally: { count: number; score: number } }[];
			latest: unknown[];
			total: {
				bad: number;
				count: number;
				good: number;
				score: number;
				very_good: number;
			};
		};
		expect(summary.total).toEqual({
			bad: 1,
			count: 3,
			good: 1,
			score: 1,
			very_good: 1,
		});
		expect(
			summary.byPlaylist.find((g) => g.key === "blitz")?.tally
		).toMatchObject({
			count: 2,
			score: 1.5,
		});
		expect(summary.byPlaylist.find((g) => g.key === "none")?.tally.count).toBe(
			1
		);
		expect(summary.byMission[0]).toMatchObject({ key: "mvm_decoy_advanced" });
		expect(summary.byModifier.find((g) => g.key === "x10")?.tally.count).toBe(
			2
		);
		expect(summary.byOutcome.find((g) => g.key === "lost")?.tally.count).toBe(
			1
		);
		expect(summary.latest).toHaveLength(3);
	});
});

const { clearPublicRatingCache, summarizePublicRatings } = await import(
	"./routes/match-ratings-public"
);

/** Example data only: `count` made-up mercs rate one run of a mission. */
async function rateMany(
	count: number,
	fields: Record<string, unknown>,
	ratingOf: (index: number) => string
) {
	for (let index = 0; index < count; index += 1) {
		const response = await rate(
			rating({
				...fields,
				rating: ratingOf(index),
				steamId: `7656119800002${String(index).padStart(4, "0")}`,
			})
		);
		expect(response.status).toBe(202);
	}
}

async function publicRatings(kind: "maps" | "missions") {
	const response = await request(`/api/renown/ratings/${kind}`);
	expect(response.status).toBe(200);
	return { body: (await response.json()) as PublicRatings, response };
}

describe("Public mission and map ratings", () => {
	beforeEach(() => {
		clearPublicRatingCache();
	});

	test("averages, counts and spreads per mission, only from 5 ratings up", async () => {
		// Decoy Advanced: 3 Very good, 1 Good, 1 Bad.
		await rateMany(5, {}, (i) =>
			i < 3 ? "very_good" : i === 3 ? "good" : "bad"
		);
		// Big Rock: only 4 ratings, so it stays hidden.
		await rateMany(
			4,
			{
				map: "mvm_bigrock",
				mission: "mvm_bigrock_advanced1",
				runId: "mvm_bigrock-1",
			},
			() => "bad"
		);
		const { body, response } = await publicRatings("missions");
		expect(response.headers.get("cache-control")).toContain("max-age=60");
		expect(body.minimum).toBe(5);
		expect(body.items).toEqual([
			{
				average: 1.4,
				count: 5,
				distribution: { bad: 1, good: 1, very_good: 3 },
				id: "mvm_decoy_advanced",
				map: "mvm_decoy",
				stars: 3.8,
			},
		]);
	});

	test("uses the mission answer, not the match answer", async () => {
		await rateMany(5, { missionRating: "bad" }, () => "very_good");
		// A match rated alone says nothing about the mission.
		await rateMany(
			3,
			{ missionRating: "", runId: "mvm_decoy-4" },
			() => "very_good"
		);
		const [item] = (await publicRatings("missions")).body.items;
		expect(item?.count).toBe(5);
		expect(item?.distribution).toEqual({ bad: 5, good: 0, very_good: 0 });
	});

	test("maps sum every mission played on them", async () => {
		await rateMany(3, {}, () => "good");
		await rateMany(
			2,
			{ mission: "mvm_decoy_intermediate", runId: "mvm_decoy-2" },
			() => "very_good"
		);
		const missions = await publicRatings("missions");
		expect(missions.body.items).toHaveLength(0);
		const maps = await publicRatings("maps");
		expect(maps.body.fromMissions).toEqual([
			{
				average: 1.4,
				count: 5,
				distribution: { bad: 0, good: 3, very_good: 2 },
				id: "mvm_decoy",
				map: "mvm_decoy",
				stars: 3.8,
			},
		]);
		// The map's own rating is its site votes: none yet.
		expect(maps.body.items).toEqual([]);
	});

	test("answers from a cache for a minute", async () => {
		await rateMany(5, {}, () => "very_good");
		expect((await publicRatings("missions")).body.items[0]?.count).toBe(5);
		await rateMany(1, { runId: "mvm_decoy-3" }, () => "bad");
		clock += 30_000;
		setSystemTime(new Date(clock));
		expect((await publicRatings("missions")).body.items[0]?.count).toBe(5);
		clock += 31_000;
		setSystemTime(new Date(clock));
		const fresh = (await publicRatings("missions")).body.items[0];
		expect(fresh?.count).toBe(6);
		expect(fresh?.distribution.bad).toBe(1);
	});

	test("an empty mission name falls back to the map", () => {
		const rows = Array.from({ length: 5 }, () => ({
			map: "mvm_coaltown",
			mission: "",
			rating: "bad" as const,
		}));
		expect(summarizePublicRatings(rows, "missions")).toEqual([
			{
				average: 0,
				count: 5,
				distribution: { bad: 5, good: 0, very_good: 0 },
				id: "mvm_coaltown",
				map: "mvm_coaltown",
				stars: 1,
			},
		]);
		expect(summarizePublicRatings(rows, "missions", 6)).toEqual([]);
	});
});
