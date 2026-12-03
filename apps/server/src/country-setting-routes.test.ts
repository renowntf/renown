import { describe, expect, test } from "bun:test";
import {
	getCasualProgression,
	type LeaderboardEntry,
	type MyCountryAnswer,
} from "@renown/game-data";

import {
	countries,
	database,
	forgetCountryChecks,
	json,
	me,
	PLAYER_COUNTRIES,
	putCountry,
	refreshSteamCountries,
	request,
	row,
	START,
	setAuthSession,
	sid,
	useCountryRoutes,
} from "./country-routes-harness";
import { TEST_SYNC_TOKEN } from "./test-helpers/route-app";
import { startingXp } from "./test-helpers/sync-payload";

// A merc's country: the site setting, the Steam profile country and the
// country filter of the boards. The nations board and the timed boards by
// country are in country-boards-routes.test.ts.
// Example data only: the mercs, countries, servers and dates are made up (harness).

useCountryRoutes();

describe("Country setting", () => {
	test("needs a session", async () => {
		expect((await request("/api/renown/me/country")).status).toBe(401);
		expect((await putCountry("SG")).status).toBe(401);
	});

	test("picks, hides and goes back to the Steam profile country", async () => {
		setAuthSession({ user: me });
		countries({ 1: { steam: "DE" } });
		let answer = await json<MyCountryAnswer>("/api/renown/me/country");
		expect(answer).toEqual({
			country: "DE",
			hidden: false,
			setting: null,
			steamCountry: "DE",
		});

		let response = await putCountry("SG");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("private");
		answer = (await response.json()) as MyCountryAnswer;
		expect(answer.country).toBe("SG");
		expect(answer.setting).toBe("SG");

		answer = (await (await putCountry("hidden")).json()) as MyCountryAnswer;
		expect(answer).toMatchObject({
			country: null,
			hidden: true,
			setting: "hidden",
		});

		answer = (await (await putCountry(null)).json()) as MyCountryAnswer;
		expect(answer).toMatchObject({
			country: "DE",
			hidden: false,
			setting: null,
		});

		// Only the code and its source are kept.
		const [stored] = database.documents(PLAYER_COUNTRIES);
		expect(Object.keys(stored ?? {}).sort()).toEqual(
			["_id", "country", "site", "steam", "updatedAt"].sort()
		);
	});

	test("refuses anything but a known code, hidden or null", async () => {
		setAuthSession({ user: me });
		for (const bad of ["sg", "XX", "Singapore", 65, ""]) {
			expect((await putCountry(bad)).status).toBe(400);
		}
		const extra = await request("/api/renown/me/country", {
			body: JSON.stringify({ ip: "203.0.113.9", setting: "SG" }),
			headers: { "content-type": "application/json" },
			method: "PUT",
		});
		expect(extra.status).toBe(400);
	});

	test("a merc with no Steam account reads nothing and cannot save", async () => {
		setAuthSession({ user: { id: "email-only", name: "Example" } });
		expect(await json<MyCountryAnswer>("/api/renown/me/country")).toEqual({
			country: null,
			hidden: false,
			setting: null,
			steamCountry: null,
		});
		expect((await putCountry("SG")).status).toBe(409);
	});
});

describe("Steam profile country", () => {
	test("is read at most once a day and keeps only the code", async () => {
		const db = database as unknown as Parameters<
			typeof refreshSteamCountries
		>[0];
		const asked: string[][] = [];
		const read = async (ids: readonly string[]) => {
			asked.push([...ids]);
			return new Map(ids.map((id) => [id, id === sid(1) ? "sg" : null]));
		};
		countries({ 1: { site: "hidden" } });
		const now = new Date(START);
		expect(await refreshSteamCountries(db, [sid(1), sid(2)], now, read)).toBe(
			2
		);
		expect(await refreshSteamCountries(db, [sid(1)], now, read)).toBe(0);
		forgetCountryChecks();
		const later = new Date(START + 3_600_000);
		expect(await refreshSteamCountries(db, [sid(1)], later, read)).toBe(0);
		expect(asked).toEqual([[sid(1), sid(2)]]);
		const stored = database.documents(PLAYER_COUNTRIES);
		const one = stored.find((doc) => doc._id === sid(1));
		// Hidden stays hidden whatever Steam says.
		expect(one).toMatchObject({ country: null, site: "hidden", steam: "SG" });
		expect(stored.find((doc) => doc._id === sid(2))).toMatchObject({
			country: null,
			steam: null,
		});
		const nextDay = new Date(START + 86_400_000);
		expect(await refreshSteamCountries(db, [sid(1)], nextDay, read)).toBe(1);
	});

	test("an old plugin's sync still counts, with no country field", async () => {
		const progression = getCasualProgression(5000);
		const response = await request("/api/renown/server-sync", {
			body: JSON.stringify({
				contracts: [],
				map: "mvm_decoy",
				mode: "rift",
				sequence: 1,
				serverId: "teufort-01",
				stats: {},
				steamId: sid(1),
				syncedAt: new Date(START).toISOString(),
				// Career XP on the curve, the season just begun.
				xp: {
					...startingXp(),
					career: 5000,
					careerGrade: progression.grade,
					careerLevel: progression.level,
					careerRank: progression.rank,
					careerTier: progression.tier,
					careerXpForLevel: progression.xpForLevel,
					careerXpToNext: progression.xpToNext,
				},
			}),
			headers: {
				authorization: `Bearer ${TEST_SYNC_TOKEN}`,
				"content-type": "application/json",
			},
			method: "POST",
		});
		expect(response.status).toBe(202);
		const board = await json<{ entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=career"
		);
		expect(board.entries[0]).toMatchObject({ country: null, steamId: sid(1) });
	});
});

describe("Country filter", () => {
	test("every entry carries its country; hidden shows none", async () => {
		database.seed("renown_leaderboard_entries", [
			row(1, 30),
			row(2, 20),
			row(3, 10),
		]);
		countries({ 1: { steam: "SG" }, 2: { site: "hidden", steam: "SG" } });
		const board = await json<{ entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=career"
		);
		expect(board.entries.map((entry) => entry.country)).toEqual([
			"SG",
			null,
			null,
		]);
	});

	test("keeps one country's mercs, ranked again, and leaves hidden ones out", async () => {
		database.seed(
			"renown_leaderboard_entries",
			Array.from({ length: 60 }, (_, index) => row(index + 1, 1000 - index))
		);
		// Merc 55 and 60 are far down the board: the filter reads before the top 50.
		countries({
			3: { site: "SG" },
			7: { site: "hidden", steam: "SG" },
			55: { steam: "SG" },
			60: { site: "SG", steam: "MY" },
		});
		const board = await json<{ country: string; entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=career&country=SG"
		);
		expect(board.country).toBe("SG");
		expect(board.entries.map((entry) => [entry.rank, entry.steamId])).toEqual([
			[1, sid(3)],
			[2, sid(55)],
			[3, sid(60)],
		]);
		const empty = await json<{ entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=wave&country=NZ"
		);
		expect(empty.entries).toEqual([]);
		expect((await request("/api/renown/leaderboards?country=sg")).status).toBe(
			400
		);
	});

	test("a map board keeps each merc's fastest clear of any mission there", async () => {
		const clear = { scope: "mission", unit: "seconds" };
		database.seed("renown_leaderboard_entries", [
			row(1, 900, { ...clear, mapId: "mvm_decoy", mode: "rift" }),
			row(1, 700, { ...clear, mapId: "mvm_decoy", mode: "aot" }),
			row(2, 800, { ...clear, mapId: "mvm_decoy", mode: "rift" }),
			row(3, 500, { ...clear, mapId: "mvm_coaltown", mode: "rift" }),
		]);
		countries({ 1: { steam: "FR" }, 2: { steam: "DE" } });
		const board = await json<{ entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=map&map=mvm_decoy"
		);
		expect(
			board.entries.map((entry) => [entry.rank, entry.steamId, entry.value])
		).toEqual([
			[1, sid(1), 700],
			[2, sid(2), 800],
		]);
		const french = await json<{ entries: LeaderboardEntry[] }>(
			"/api/renown/leaderboards?scope=map&map=mvm_decoy&country=DE"
		);
		expect(french.entries.map((entry) => entry.steamId)).toEqual([sid(2)]);
		expect((await request("/api/renown/leaderboards?scope=map")).status).toBe(
			400
		);
	});
});
