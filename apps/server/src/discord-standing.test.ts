import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { createFakeMongoClient } from "./test-helpers/fake-mongo";
import { createTestEnv, mockRouteModules } from "./test-helpers/route-app";

// One merc's standing for the Discord bot's /rank and /profile: their levels,
// their places on the two level boards, and the country they show.
// Example data only: the mercs, names and countries are made up.

const database = createFakeMongoClient();
// The stores load the database, env and auth modules: all mocked first.
mockRouteModules({
	collection: (name) => database.collection(name),
	env: createTestEnv(),
	session: () => null,
});
const { readStanding } = await import("./discord/standing");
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

beforeEach(() => {
	database.clear();
});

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
});
