import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { getCasualProgression } from "@renown/game-data";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { createTestEnv, mockRouteModules } from "./test-helpers/route-app";

// One merc's standing for the Discord bot's /rank and /profile: their levels,
// their places on the two level boards, and the country they show.
// Example data only: the mercs, names and countries are made up.

const database = createFakeMongoClient();
// The stores load the database, env and auth modules: all mocked first.
const testEnv = createTestEnv({
	STEAM_API_KEY: undefined as string | undefined,
});
mockRouteModules({
	collection: (name) => database.collection(name),
	env: testEnv,
	session: () => null,
});
const { readStanding } = await import("./discord/standing");
const { forgetSteamFriends } = await import("./steam-friends");
// The fake covers the calls the standing makes.
const db = database as unknown as Db;

function sid(n: number): string {
	return `7656119800000${String(n).padStart(4, "0")}`;
}

function entry(
	n: number,
	value: number,
	board: { displayName?: string; scope?: string; seasonNumber?: number } = {}
) {
	return {
		displayName: board.displayName ?? `Merc ${n}`,
		mapId: "global",
		mode: "global",
		scope: board.scope ?? "career",
		...(board.seasonNumber === undefined
			? {}
			: { seasonNumber: board.seasonNumber }),
		steamId: sid(n),
		unit: "level",
		updatedAt: new Date("2026-12-01T00:00:00.000Z"),
		value,
	};
}

const realFetch = globalThis.fetch;

/** Steam has a name for every account it is asked about. */
function steamKnowsAll(): void {
	testEnv.STEAM_API_KEY = "0123456789abcdef0123456789abcdef";
	globalThis.fetch = ((input: string | URL | Request) => {
		const ids = new URL(String(input)).searchParams.get("steamids") ?? "";
		return Promise.resolve(
			Response.json({
				response: {
					players: ids
						.split(",")
						.map((steamid) => ({ personaname: "Example Steam Name", steamid })),
				},
			})
		);
	}) as typeof fetch;
}

function restoreSteam(): void {
	testEnv.STEAM_API_KEY = undefined;
	globalThis.fetch = realFetch;
	forgetSteamFriends();
}

beforeEach(() => {
	database.clear();
	restoreSteam();
});

afterAll(restoreSteam);

describe("readStanding", () => {
	test("gives the levels and places on both boards, ties sharing a place", async () => {
		database.seed("renown_leaderboard_entries", [
			entry(1, 40),
			entry(2, 50),
			entry(3, 40),
			entry(4, 10),
			entry(1, 7, { scope: "season", seasonNumber: 3 }),
			entry(2, 9, { scope: "season", seasonNumber: 3 }),
			entry(3, 12, { scope: "season", seasonNumber: 3 }),
		]);
		database.seed("renown_player_countries", [
			{ _id: sid(1), country: "SG", steam: "SG", updatedAt: new Date() },
		]);
		expect(await readStanding(db, sid(1), 3)).toEqual({
			careerLevel: 40,
			careerPlace: 2,
			country: "SG",
			displayName: "Merc 1",
			seasonLevel: 7,
			seasonPlace: 3,
			steamId: sid(1),
		});
		// Mercs on the same value share the place.
		expect((await readStanding(db, sid(3), 3))?.careerPlace).toBe(2);
		expect((await readStanding(db, sid(4), 3))?.careerPlace).toBe(4);
	});

	test("counts only the season the season board holds", async () => {
		database.seed("renown_leaderboard_entries", [
			entry(1, 30),
			entry(1, 5, { scope: "season", seasonNumber: 3 }),
			entry(2, 80, { scope: "season", seasonNumber: 2 }),
			entry(3, 6, { scope: "season", seasonNumber: 3 }),
		]);
		const standing = await readStanding(db, sid(1), 3);
		expect(standing).toMatchObject({ seasonLevel: 5, seasonPlace: 2 });
		// Last season's level is not this season's.
		expect(await readStanding(db, sid(1), 4)).toMatchObject({
			seasonLevel: null,
			seasonPlace: null,
		});
		// A board that keeps every season counts them all.
		expect(await readStanding(db, sid(1), null)).toMatchObject({
			seasonPlace: 3,
		});
	});

	test("a merc only on the site is named from their account, with no places", async () => {
		database.seed("account", [
			{ accountId: sid(5), providerId: "steam", userId: "standing-merc-5" },
		]);
		database.seed("user", [
			{ _id: "standing-merc-5", name: "Example Site Merc" },
		]);
		expect(await readStanding(db, sid(5), 3)).toEqual({
			careerLevel: null,
			careerPlace: null,
			country: null,
			displayName: "Example Site Merc",
			seasonLevel: null,
			seasonPlace: null,
			steamId: sid(5),
		});
	});

	test("a hidden country is not shown", async () => {
		database.seed("renown_leaderboard_entries", [entry(1, 30)]);
		database.seed("renown_player_countries", [
			{
				_id: sid(1),
				country: null,
				site: "hidden",
				steam: "SG",
				updatedAt: new Date(),
			},
		]);
		expect((await readStanding(db, sid(1), 3))?.country).toBeNull();
	});

	test("a Steam account Renown never saw has no standing", async () => {
		database.seed("renown_leaderboard_entries", [entry(1, 30)]);
		expect(await readStanding(db, sid(9), 3)).toBeNull();
		// Nor one whose only board name is blank and has no site account.
		database.seed("renown_leaderboard_entries", [
			entry(8, 3, { displayName: " " }),
		]);
		expect(await readStanding(db, sid(8), 3)).toBeNull();
	});

	test("a name on Steam alone does not make a merc known (#36)", async () => {
		steamKnowsAll();
		database.seed("renown_leaderboard_entries", [
			entry(1, 30),
			entry(2, 4, { scope: "season", seasonNumber: 3 }),
		]);
		database.seed("renown_server_progress", [
			{
				seasonNumber: 3,
				serverId: "busy",
				steamId: sid(3),
				syncedAt: new Date("2026-12-14T09:00:00.000Z"),
				xp: { career: 100, season: 100 },
			},
		]);
		expect(await readStanding(db, sid(9), 3)).toBeNull();
		// On a board or with progress they are, under their Steam name.
		for (const n of [1, 2, 3]) {
			expect((await readStanding(db, sid(n), 3))?.displayName).toBe(
				"Example Steam Name"
			);
		}
	});

	test("levels are the site's, added up over every server; the name is not the sync stand-in (#15)", async () => {
		database.seed("renown_leaderboard_entries", [
			entry(1, 2, { displayName: `Steam ${sid(1).slice(-6)}` }),
			entry(2, 50),
			entry(1, 1, { scope: "season", seasonNumber: 3 }),
		]);
		database.seed("account", [
			{ accountId: sid(1), providerId: "steam", userId: "standing-merc-1" },
		]);
		database.seed("user", [{ _id: "standing-merc-1", name: "Example Merc" }]);
		database.seed("renown_server_progress", [
			{
				seasonNumber: 3,
				serverId: "quiet",
				steamId: sid(1),
				syncedAt: new Date("2026-12-14T10:00:00.000Z"),
				xp: { career: 100, season: 0 },
			},
			{
				seasonNumber: 3,
				serverId: "busy",
				steamId: sid(1),
				syncedAt: new Date("2026-12-14T09:00:00.000Z"),
				xp: { career: 30_000, season: 30_000 },
			},
		]);
		const standing = await readStanding(db, sid(1), 3);
		expect(standing).toMatchObject({
			careerLevel: getCasualProgression(30_100).level,
			careerPlace: 2,
			displayName: "Example Merc",
			seasonLevel: getCasualProgression(30_000).level,
		});
		// Last season's XP is not this season's level.
		expect((await readStanding(db, sid(1), 4))?.seasonLevel).toBeNull();
	});
});
