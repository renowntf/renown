import { describe, expect, test } from "bun:test";
import {
	ACHIEVEMENT_COIN_COUNT,
	type AchievementProgress,
} from "@renown/game-data";
import {
	ada,
	ben,
	clock,
	database,
	entry,
	getJson,
	progressOf,
	request,
	setAuthSession,
	setCoinsDown,
	START,
	sync,
	useAchievementsRoutes,
} from "./achievements-routes-harness";

useAchievementsRoutes();

/** Signed in, but no Steam account linked. */
const cy = { id: "coin-merc-3", name: "Example Newcomer" };

describe("Reading achievements", () => {
	test("a merc with nothing counted has every achievement and no coin", async () => {
		const { data, response } = await getJson<AchievementProgress>(
			`/api/renown/achievements/player/${ben.steamId}`
		);
		expect(response.headers.get("cache-control")).toContain("public");
		expect(data.steamId).toBe(ben.steamId);
		expect(data.coins).toBe(0);
		expect(data.coinsTotal).toBe(ACHIEVEMENT_COIN_COUNT);
		expect(data.achievements).toHaveLength(ACHIEVEMENT_COIN_COUNT / 4);
		expect(data.titles).toEqual([]);
	});

	test("the public answer shows value, tier, next goal and coin dates", async () => {
		await sync({ stats: { robotsKilled: 1200, tanksDestroyed: 1000 } });
		const struck = new Date(clock).toISOString();
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "scrap-merchant")).toEqual({
			id: "scrap-merchant",
			next: 5000,
			struckAt: [struck, struck, null, null],
			tier: 1,
			value: 1200,
		});
		expect(entry(progress, "tank-buster")).toEqual({
			id: "tank-buster",
			next: null,
			struckAt: [struck, struck, struck, struck],
			tier: 3,
			value: 1000,
		});
		expect(progress.coins).toBe(6);
		expect(progress.coinsByTier).toEqual([2, 2, 1, 1]);
		expect(progress.titles).toEqual(["Tank Buster"]);
		expect(progress.xpEarned).toBe(100 + 250 + 100 + 250 + 500 + 1000);
		expect(progress.xpPending).toBe(0);
	});

	test("reading never strikes a coin: a goal reached waits for the next sync", async () => {
		database.seed("renown_server_progress", [
			{
				serverId: "teufort-01",
				stats: { robotsKilled: 100 },
				steamId: ada.steamId,
				syncedAt: new Date(START),
				xp: { career: 0 },
			},
		]);
		const progress = await progressOf(ada.steamId);
		const robots = entry(progress, "scrap-merchant");
		expect(robots.tier).toBe(0);
		expect(robots.struckAt).toEqual([null, null, null, null]);
		expect(progress.xpEarned).toBe(0);
		expect(progress.xpPending).toBe(100);
		expect(database.documents("renown_achievement_coins")).toHaveLength(0);
	});

	test("the signed-in merc reads their own coins, privately", async () => {
		await sync({ stats: { robotsKilled: 100 } });
		expect((await request("/api/renown/achievements")).status).toBe(401);
		setAuthSession({ user: { id: ada.id, name: ada.name } });
		const own = await getJson<AchievementProgress>("/api/renown/achievements");
		expect(own.response.headers.get("cache-control")).toContain("private");
		expect(own.data.steamId).toBe(ada.steamId);
		expect(own.data.coins).toBe(1);
		setAuthSession({ user: { id: ben.id, name: ben.name } });
		const other = await getJson<AchievementProgress>(
			"/api/renown/achievements"
		);
		expect(other.data.steamId).toBe(ben.steamId);
		expect(other.data.coins).toBe(0);
	});

	test("an account with no linked Steam ID has no coins", async () => {
		setAuthSession({ user: { id: cy.id, name: cy.name } });
		const { data } = await getJson<AchievementProgress>(
			"/api/renown/achievements"
		);
		expect(data.steamId).toBeNull();
		expect(data.coins).toBe(0);
		expect(data.achievements).toHaveLength(ACHIEVEMENT_COIN_COUNT / 4);
	});

	test("a Steam ID of the wrong shape is refused", async () => {
		for (const steamId of ["123", "STEAM_0:1:12345", "7656119800000500x"]) {
			const response = await request(
				`/api/renown/achievements/player/${steamId}`
			);
			expect(response.status).toBe(400);
		}
	});

	test("a failing database answers 503, not an empty book", async () => {
		setCoinsDown(true);
		const response = await request(
			`/api/renown/achievements/player/${ada.steamId}`
		);
		expect(response.status).toBe(503);
	});
});
