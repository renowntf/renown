import { describe, expect, test } from "bun:test";
import {
	ACHIEVEMENT_NEWS_MAX,
	type AchievementStrike,
	ACHIEVEMENTS,
	classXpForLevel,
	weaponLevel,
	weaponXp,
} from "@renown/game-data";
import {
	ada,
	ben,
	clock,
	database,
	entry,
	progressOf,
	setCoinsDown,
	START,
	sync,
	useAchievementsRoutes,
} from "./achievements-routes-harness";
import { syncXp } from "./test-helpers/sync-payload";

useAchievementsRoutes();

function coinRow(steamId: string, achievementId: string, tier: number) {
	return database
		.documents("renown_achievement_coins")
		.find((doc) => doc._id === `${steamId}:${achievementId}:${tier}`);
}

function names(strikes: AchievementStrike[]): string[] {
	return strikes.map((strike) => `${strike.id}:${strike.tier}`);
}

describe("Striking coins on a sync", () => {
	test("a sync below every goal strikes nothing", async () => {
		expect(
			await sync({ stats: { robotsKilled: 99, tanksDestroyed: 4 } })
		).toEqual([]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(0);
	});

	test("reaching a goal strikes the coin and names its metal and XP", async () => {
		const strikes = await sync({ stats: { robotsKilled: 100 } });
		expect(strikes).toEqual([
			{
				id: "scrap-merchant",
				label: "Gravel",
				name: "Scrap Merchant",
				tier: 0,
				tierId: "gravel",
				title: "",
				xp: 100,
			},
		]);
		const row = coinRow(ada.steamId, "scrap-merchant", 0);
		expect(row).toMatchObject({
			achievementId: "scrap-merchant",
			announcedBy: "teufort-01",
			steamId: ada.steamId,
			tier: 0,
			value: 100,
			xp: 100,
		});
		expect(row?.struckAt).toEqual(new Date(clock));
		expect(row?.announcedAt).toEqual(new Date(clock));
	});

	test("a coin is announced once, however often the merc syncs", async () => {
		expect(names(await sync({ stats: { robotsKilled: 100 } }))).toEqual([
			"scrap-merchant:0",
		]);
		expect(await sync({ stats: { robotsKilled: 150 } })).toEqual([]);
		expect(await sync({ stats: { robotsKilled: 999 } })).toEqual([]);
		expect(names(await sync({ stats: { robotsKilled: 1000 } }))).toEqual([
			"scrap-merchant:1",
		]);
		expect(await sync({ stats: { robotsKilled: 1001 } })).toEqual([]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(2);
	});

	test("a jump over several goals strikes every coin on the way", async () => {
		const strikes = await sync({ stats: { tanksDestroyed: 1000 } });
		expect(names(strikes)).toEqual([
			"tank-buster:0",
			"tank-buster:1",
			"tank-buster:2",
			"tank-buster:3",
		]);
		expect(strikes.map((strike) => strike.xp)).toEqual([100, 250, 500, 1000]);
		expect(strikes.map((strike) => strike.title)).toEqual([
			"",
			"",
			"",
			"Tank Buster",
		]);
	});

	test("one answer carries at most eight coins and the rest follow", async () => {
		// A veteran's first sync: 5 achievements at Australium, 20 coins.
		const veteran = {
			giantsKilled: 2000,
			headshots: 5000,
			revives: 1000,
			robotsKilled: 25_000,
			tanksDestroyed: 1000,
		};
		const first = await sync({ stats: veteran });
		expect(first).toHaveLength(ACHIEVEMENT_NEWS_MAX);
		// Lower metals come first.
		expect(first.map((strike) => strike.tier)).toEqual([
			0, 0, 0, 0, 0, 1, 1, 1,
		]);
		expect(database.documents("renown_achievement_coins")).toHaveLength(20);
		const second = await sync({ stats: veteran });
		const third = await sync({ stats: veteran });
		const fourth = await sync({ stats: veteran });
		expect(second).toHaveLength(8);
		expect(third).toHaveLength(4);
		expect(fourth).toEqual([]);
		const told = names([...first, ...second, ...third]);
		expect(new Set(told).size).toBe(20);
		const paid = [...first, ...second, ...third].reduce(
			(sum, strike) => sum + strike.xp,
			0
		);
		expect(paid).toBe(5 * (100 + 250 + 500 + 1000));
		const progress = await progressOf(ada.steamId);
		expect(progress.xpEarned).toBe(paid);
		expect(progress.xpPending).toBe(0);
	});

	test("two game servers never pay the same coin", async () => {
		expect(
			names(await sync({ serverId: "teufort-01", stats: { revives: 5 } }))
		).toEqual(["second-wind:0"]);
		// The other server adds its own five, short of the next goal.
		expect(
			await sync({ serverId: "expeditions-01", stats: { revives: 5 } })
		).toEqual([]);
		expect(coinRow(ada.steamId, "second-wind", 0)?.announcedBy).toBe(
			"teufort-01"
		);
	});

	test("stats of every game server add up, and a report counts once", async () => {
		await sync({ serverId: "teufort-01", stats: { robotsKilled: 60 } });
		// 60 on one server and 70 on the other: past the goal of 100.
		const other = { serverId: "expeditions-01", stats: { robotsKilled: 70 } };
		expect(names(await sync(other))).toEqual(["scrap-merchant:0"]);
		expect(await sync(other)).toEqual([]);
		expect(entry(await progressOf(ada.steamId), "scrap-merchant").value).toBe(
			130
		);
	});

	test("a stat of the MvM sheet counts for its coin", async () => {
		const [goal = 0] =
			ACHIEVEMENTS.find(({ id }) => id === "ze-uber-is-ready")?.goals ?? [];
		expect(goal).toBeGreaterThan(0);
		expect(names(await sync({ stats: { uberchargesDeployed: goal } }))).toEqual(
			["ze-uber-is-ready:0"]
		);
		expect(entry(await progressOf(ada.steamId), "ze-uber-is-ready").value).toBe(
			goal
		);
	});

	test("a class level strikes its coin at the next sync, once", async () => {
		const veteran = { classXp: { engineer: classXpForLevel(25) } };
		expect(names(await sync(veteran))).toEqual([]);
		expect(names(await sync(veteran))).toEqual([
			"class-engineer:0",
			"class-engineer:1",
		]);
		expect(await sync(veteran)).toEqual([]);
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "class-engineer").value).toBe(25);
		// Nobody earns a coin for the level everyone starts at.
		expect(entry(progress, "class-medic").value).toBe(0);
	});

	test("weapon levels count for their class's Quartermaster", async () => {
		const kills = { kills: 5000 };
		database.seed("renown_weapon_mastery", [
			{
				_id: ada.steamId,
				counts: { minigun: kills },
				paid: [],
				steamId: ada.steamId,
			},
		]);
		await sync();
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "quartermaster-heavy").value).toBe(
			weaponLevel(weaponXp(kills)).level
		);
		expect(entry(progress, "quartermaster-scout").value).toBe(0);
	});

	test("each merc strikes their own coins", async () => {
		await sync({ stats: { backstabs: 25 } });
		expect(
			names(await sync({ stats: { backstabs: 25 }, steamId: ben.steamId }))
		).toEqual(["backstab-bulletin:0"]);
		expect(coinRow(ada.steamId, "backstab-bulletin", 0)).toBeDefined();
		expect(coinRow(ben.steamId, "backstab-bulletin", 0)).toBeDefined();
	});

	test("hours played, career level and spell tokens count", async () => {
		const strikes = await sync({
			inventory: {
				equippedSpell: null,
				spellTokens: { bats: 2, fireball: 1, teleport: 1 },
				tokens: {},
			},
			stats: { timePlayedSeconds: 3600 },
			// Career level 32 on the XP curve.
			xp: syncXp(26_250),
		});
		expect(names(strikes)).toEqual([
			"shift-worker:0",
			"career-merc:0",
			"spellbound:0",
			"career-merc:1",
			"spellbound:1",
		]);
	});

	test("a career that went from level 149 into tier 2 has reached level 150", async () => {
		await sync({ xp: syncXp(455_499) });
		await sync({ xp: syncXp(455_499) });
		expect(coinRow(ada.steamId, "career-merc", 2)).toBeDefined();
		expect(coinRow(ada.steamId, "career-merc", 3)).toBeUndefined();
		// The level itself is 1 again here.
		await sync({ xp: syncXp(455_600) });
		expect(coinRow(ada.steamId, "career-merc", 3)).toBeDefined();
		expect(entry(await progressOf(ada.steamId), "career-merc").value).toBe(150);
	});

	test("a cleared stock mission counts for the tour, the stamps and the robots", async () => {
		const run = (missionId: string, runId: string) => ({
			completed: true,
			ducksEarned: 0,
			durationSeconds: 1800,
			missionId,
			runId,
			stars: 0,
			wave: 8,
			waveStars: [],
		});
		const first = await sync({
			run: run("mvm_decoy", "example-run-1"),
			stats: { missionsCompleted: 1 },
		});
		// Mission Accomplished (a stat) and the first stamp. A clear spots no
		// robots: only robots seen on a wave count for the Robot Spotter.
		expect(names(first)).toContain("mission-accomplished:0");
		expect(names(first)).toContain("stamp-collector:0");
		const afterOne = await progressOf(ada.steamId);
		expect(entry(afterOne, "tour-of-duty").value).toBe(1);
		expect(entry(afterOne, "stamp-collector").value).toBe(1);
		expect(entry(afterOne, "robot-spotter").value).toBe(0);

		// The same mission again changes nothing; two more missions reach 3.
		await sync({ run: run("mvm_decoy", "example-run-2") });
		expect(entry(await progressOf(ada.steamId), "tour-of-duty").value).toBe(1);
		await sync({
			map: "mvm_coaltown",
			run: run("mvm_coaltown", "example-run-3"),
		});
		const third = await sync({
			map: "mvm_mannworks",
			run: run("mvm_mannworks", "example-run-4"),
		});
		expect(names(third)).toContain("tour-of-duty:0");
		expect(names(third)).toContain("stamp-collector:1");
		const afterThree = await progressOf(ada.steamId);
		expect(entry(afterThree, "tour-of-duty").value).toBe(3);
		expect(entry(afterThree, "stamp-collector").value).toBe(3);
	});

	test("a run that was not cleared does not count as a clear", async () => {
		await sync({
			run: {
				completed: false,
				ducksEarned: 0,
				durationSeconds: 600,
				missionId: "mvm_decoy",
				runId: "example-run-1",
				stars: 0,
				wave: 4,
				waveStars: [],
			},
		});
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "tour-of-duty").value).toBe(0);
		expect(entry(progress, "stamp-collector").value).toBe(0);
	});

	test("completed mission and season contracts count", async () => {
		const strikes = await sync({
			contracts: [
				{ completed: true, id: "mission-mvm-decoy-complete", progress: 1 },
				{ completed: true, id: "season-kill-feed", progress: 250 },
			],
		});
		expect(names(strikes)).toContain("stamp-collector:0");
		expect(names(strikes)).toContain("decorated:0");
		const progress = await progressOf(ada.steamId);
		expect(entry(progress, "tour-of-duty").value).toBe(1);
		expect(entry(progress, "decorated").value).toBe(1);
	});

	test("a robot the game server logged counts for the Robot Spotter", async () => {
		const logged = (robotId: string, giant: boolean) => ({
			_id: `${ada.steamId}:${robotId}`,
			giant,
			robotId,
			steamId: ada.steamId,
		});
		database.seed("renown_robot_log", [
			logged("heavyweight-champ", false),
			// A giant with no name of its own is "giant-heavy" in the Book.
			logged("heavy", true),
			// Not in the roster: a Workshop robot.
			logged("example-workshop-robot", false),
			{ ...logged("sir-nukesalot", true), steamId: ben.steamId },
		]);
		await sync();
		expect(entry(await progressOf(ada.steamId), "robot-spotter").value).toBe(2);
	});

	test("a coin struck stays struck when its number drops", async () => {
		await sync({
			inventory: {
				equippedSpell: null,
				spellTokens: { bats: 1 },
				tokens: {},
			},
		});
		// The spell was cast: the merc holds no token any more.
		expect(
			await sync({
				inventory: { equippedSpell: null, spellTokens: {}, tokens: {} },
			})
		).toEqual([]);
		const spells = entry(await progressOf(ada.steamId), "spellbound");
		expect(spells.value).toBe(0);
		expect(spells.tier).toBe(0);
		expect(spells.struckAt[0]).not.toBeNull();
	});

	test("a failing coin store never costs the merc the sync", async () => {
		setCoinsDown(true);
		expect(await sync({ stats: { robotsKilled: 100 } })).toEqual([]);
		expect(database.documents("renown_server_progress")).toHaveLength(1);
		// The coin is struck and paid at the next sync that works.
		setCoinsDown(false);
		expect(names(await sync({ stats: { robotsKilled: 100 } }))).toEqual([
			"scrap-merchant:0",
		]);
	});

	test("a coin the catalog no longer has is never announced", async () => {
		database.seed("renown_achievement_coins", [
			{
				_id: `${ada.steamId}:retired-feat:0`,
				achievementId: "retired-feat",
				announcedAt: null,
				announcedBy: null,
				steamId: ada.steamId,
				struckAt: new Date(START),
				tier: 0,
				value: 1,
				xp: 0,
			},
		]);
		expect(await sync()).toEqual([]);
		expect(coinRow(ada.steamId, "retired-feat", 0)?.announcedAt).toBeNull();
	});
});
