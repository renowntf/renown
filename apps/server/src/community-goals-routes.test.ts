import { describe, expect, test } from "bun:test";
import {
	type CommunityGoalDefinition,
	rotationWeeklyGoal,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	counts,
	EMAIL_ONLY,
	goals,
	merc,
	other,
	rawSync,
	sync,
	weeklyOf,
} from "./community-goals-fixtures";
import {
	database,
	db,
	MISSION,
	request,
	setClock,
	setSession,
	useCommunityGoalRoutes,
	WEDNESDAY,
} from "./community-goals-routes-harness";

// Community goals through the API: tallies from syncs and reading the goals.

useCommunityGoalRoutes(merc, other);

const { forgetCommunityBoards, readCommunityBoard } = await import(
	"./community-goals-board"
);

describe("Tallies from syncs", () => {
	test("each sync adds only what is new; a resent or stale sync adds nothing", async () => {
		const hour = "2027-03-10T11:00:00.000Z";
		await sync({
			playerClass: "demoman",
			playlistId: "missions",
			sequence: 1,
			stats: { robotsKilled: 30, wavesCleared: 2 },
		});
		await sync({
			cleared: true,
			playerClass: "demoman",
			playlistId: "missions",
			sequence: 2,
			stats: { missionsCompleted: 1, robotsKilled: 90, wavesCleared: 7 },
		});
		const after = counts("renown_community_tallies", hour);
		// The same report again, and an older one: refused, nothing counted.
		const resent = await rawSync({
			cleared: true,
			playerClass: "demoman",
			playlistId: "missions",
			sequence: 2,
			stats: { missionsCompleted: 1, robotsKilled: 90, wavesCleared: 7 },
		});
		expect(resent.status).toBe(409);
		const stale = await rawSync({
			playerClass: "demoman",
			sequence: 1,
			stats: { robotsKilled: 30, wavesCleared: 2 },
		});
		expect(stale.status).toBe(409);
		// A newer report with the same numbers adds nothing either.
		await sync({
			cleared: true,
			playerClass: "demoman",
			playlistId: "missions",
			sequence: 3,
			stats: { missionsCompleted: 1, robotsKilled: 90, wavesCleared: 7 },
		});
		const community = counts("renown_community_tallies", hour);
		expect(community).toEqual(after);
		expect(community).toMatchObject({
			missionsCompleted: 1,
			[`missionsCompleted@${MISSION}`]: 1,
			[`missionsCompleted@${MISSION}~demoman`]: 1,
			"missionsCompleted@missions": 1,
			"missionsCompleted~demoman": 1,
			robotsKilled: 90,
			wavesCleared: 7,
			[`wavesCleared@${MISSION}`]: 7,
			"wavesCleared~demoman": 7,
			// The first wave punched the daily duty card, once a day.
			dutyPunches: 1,
		});
		// The merc's own tally holds the same.
		expect(
			counts("renown_community_merc_tallies", `${merc.steamId}:${hour}`)
		).toEqual(community);
	});

	test("a stat that went down was reset: what it shows now is new", async () => {
		const hour = "2027-03-10T11:00:00.000Z";
		await sync({ sequence: 1, stats: { robotsKilled: 50 } });
		await sync({ sequence: 2, stats: { robotsKilled: 8 } });
		expect(counts("renown_community_tallies", hour).robotsKilled).toBe(58);
	});

	test("a merc's first counted sync counts from their last report", async () => {
		const hour = "2027-03-10T11:00:00.000Z";
		// Reported before community goals counted anything.
		database.seed("renown_server_progress", [
			{
				sequence: 4,
				serverId: "teufort-01",
				stats: { missionsCompleted: 40, robotsKilled: 4000 },
				steamId: merc.steamId,
			},
		]);
		await sync({
			sequence: 5,
			stats: { missionsCompleted: 41, robotsKilled: 4070 },
		});
		expect(counts("renown_community_tallies", hour)).toMatchObject({
			missionsCompleted: 1,
			robotsKilled: 70,
		});
	});
});

describe("Reading the goals", () => {
	test("outside December the rotation runs a season and a weekly boss", async () => {
		const { entries, response } = await goals();
		expect(response.headers.get("cache-control")).toContain("public");
		// The season boss follows the season in force: on 10 March 2027 the
		// launch season's monthly chain is in Season 3 (16 Feb to 15 Mar).
		expect(entries.map((entry) => entry.definition.id)).toEqual([
			"rotation-season-3",
			"rotation-week-2027-03-09",
		]);
		for (const entry of entries) {
			expect(entry.state.status).toBe("active");
			expect(entry.state.hp).toBe(entry.state.maxHp);
			expect(entry.me).toBeNull();
			expect(entry.contributors).toBe(0);
		}
	});

	test("Smissmas bosses run in December 2026", async () => {
		setClock(Date.parse("2026-12-10T12:00:00.000Z"));
		const { entries } = await goals();
		expect(entries.map((entry) => entry.definition.id)).toEqual([
			"smissmas-2026-saint-nickel",
			"smissmas-2026-week-2",
		]);
	});

	test("signed out: the board, the top mercs and no me", async () => {
		await sync({
			cleared: true,
			sequence: 1,
			stats: { missionsCompleted: 1, wavesCleared: 7 },
		});
		await sync({
			sequence: 1,
			serverId: "expeditions-01",
			stats: { wavesCleared: 2 },
			steamId: other.steamId,
		});
		const { entries } = await goals();
		const weekly = weeklyOf(entries);
		expect(weekly.contributors).toBe(2);
		expect(weekly.me).toBeNull();
		expect(weekly.top.map((row) => row.rank)).toEqual([1, 2]);
		expect(weekly.top[0]?.displayName).toBe(`Steam ${merc.steamId.slice(-6)}`);
		expect(weekly.top[0]?.damage ?? 0).toBeGreaterThan(
			weekly.top[1]?.damage ?? 0
		);
		expect(weekly.state.hp).toBeLessThan(weekly.state.maxHp);
	});

	test("signed in: my damage, rank and where it came from", async () => {
		await sync({
			cleared: true,
			sequence: 1,
			stats: { missionsCompleted: 1, wavesCleared: 7 },
		});
		await sync({
			sequence: 1,
			serverId: "expeditions-01",
			stats: { wavesCleared: 2 },
			steamId: other.steamId,
		});
		setSession({ user: other });
		const { entries, response } = await goals();
		expect(response.headers.get("cache-control")).toContain("private");
		const weekly = weeklyOf(entries);
		expect(weekly.me?.rank).toBe(2);
		expect(weekly.me?.damage).toBe(weekly.top[1]?.damage ?? -1);
		expect(weekly.me?.bySource.waves?.count).toBe(2);
		expect(weekly.me?.vote).toBeNull();
		setSession({ user: merc });
		const mine = weeklyOf((await goals()).entries).me;
		expect(mine?.rank).toBe(1);
		expect(mine?.bySource.missions).toMatchObject({ count: 1, damage: 1000 });
		// An account with no Steam has no damage of its own.
		setSession({ user: EMAIL_ONLY });
		expect(weeklyOf((await goals()).entries).me).toBeNull();
		const answer = await request("/api/renown/community-goals");
		expect(await answer.json()).toMatchObject({ needsSteam: true });
	});

	test("requests at the same moment wait for one board", async () => {
		const asked: string[] = [];
		const counted = {
			collection: (name: string) => {
				asked.push(name);
				return database.collection(name);
			},
		} as unknown as Db;
		const goal = rotationWeeklyGoal(WEDNESDAY);
		const read = () => readCommunityBoard(counted, goal, WEDNESDAY);
		const [first, second] = await Promise.all([read(), read()]);
		expect(second).toBe(first);
		const builds = asked.filter((name) => name === "renown_community_tallies");
		expect(builds).toHaveLength(1);
		expect(await read()).toBe(first);
	});

	test("a board from before a new count is neither joined nor kept", async () => {
		const goal = rotationWeeklyGoal(WEDNESDAY);
		const read = () => readCommunityBoard(db, goal, WEDNESDAY);
		const before = read();
		// A sync adds its counts while the first board is worked out.
		forgetCommunityBoards();
		const after = read();
		expect(await after).not.toBe(await before);
		expect(await read()).toBe(await after);
	});

	test("Admin's goals replace the defaults", async () => {
		const goal: CommunityGoalDefinition = {
			...rotationWeeklyGoal(WEDNESDAY),
			id: "admin-week",
			name: "Admin's week",
		};
		database.seed("renown_game_config", [
			{ _id: "current", communityGoals: [JSON.parse(JSON.stringify(goal))] },
		]);
		const { entries } = await goals();
		// A stored config without a season follows the default one, as above.
		expect(entries.map((entry) => entry.definition.id)).toEqual([
			"rotation-season-3",
			"admin-week",
		]);
	});

	test("Admin cannot save a goal that breaks the rules", async () => {
		setSession({ user: { ...merc, role: "admin" } });
		const goal = {
			...JSON.parse(JSON.stringify(rotationWeeklyGoal(WEDNESDAY))),
			boss: { ...rotationWeeklyGoal(WEDNESDAY).boss, robotId: "no-such-robot" },
			id: "broken-week",
		};
		const response = await request("/api/renown/admin/config", {
			body: JSON.stringify({ communityGoals: [goal] }),
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		expect(response.status).toBe(400);
		const fixed = await request("/api/renown/admin/config", {
			body: JSON.stringify({
				communityGoals: [{ ...goal, boss: rotationWeeklyGoal(WEDNESDAY).boss }],
				version: null,
			}),
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		expect(fixed.status).toBe(202);
	});
});
