import { describe, expect, setSystemTime, test } from "bun:test";
import {
	encodeGauntletSeed,
	type GauntletBoardAnswer,
	getCasualProgression,
	parseGauntletSeed,
} from "@renown/game-data";

import {
	ada,
	ben,
	database,
	json,
	request,
	START,
	useGauntletRoutes,
} from "./gauntlet-routes-harness";

// The MOTD ticket of the pick page and the Gauntlet board. The picks
// themselves are in gauntlet-picks-routes.test.ts.
// Example data only: the mercs, servers and runs are made up (harness).

useGauntletRoutes();

describe("MOTD ticket for the pick page", () => {
	test("accepts the pick purpose, with no run id or the plugin's empty one", async () => {
		for (const body of [
			{ purpose: "pick", serverId: "teufort-01", steamId: ada.steamId },
			{
				purpose: "pick",
				runId: "",
				serverId: "teufort-01",
				steamId: ada.steamId,
			},
		]) {
			const response = await request(
				"/api/renown/motd-ticket",
				json("POST", body, true)
			);
			expect(response.status).toBe(201);
		}
		const withRun = await request(
			"/api/renown/motd-ticket",
			json(
				"POST",
				{
					purpose: "pick",
					runId: "srv1-run42",
					serverId: "teufort-01",
					steamId: ada.steamId,
				},
				true
			)
		);
		expect(withRun.status).toBe(400);
		const stored = database.documents("renown_motd_tickets");
		expect(stored.map((ticket) => ticket.purpose)).toEqual(["pick", "pick"]);
		expect(stored.every((ticket) => !("runId" in ticket))).toBe(true);
	});
});

describe("Gauntlet board", () => {
	const season = getCasualProgression(0);
	const xp = {
		career: 0,
		careerGrade: season.grade,
		careerLevel: season.level,
		careerRank: season.rank,
		careerTier: season.tier,
		careerXpForLevel: season.xpForLevel,
		careerXpToNext: season.xpToNext,
		season: 0,
		seasonGrade: season.grade,
		seasonLevel: season.level,
		seasonPassLevel: season.level,
		seasonTier: season.tier,
		seasonXpForLevel: season.xpForLevel,
		seasonXpToNext: season.xpToNext,
		spellShards: 0,
		teamSupport: 0,
		weeklyBoostBank: 100_000,
		weeklyBoostConsumed: 0,
		weeklyBoostUnlocked: false,
		weeklyDailyStreak: 0,
		weeklyDailyStreakGoal: 3,
	};
	let sequence = 0;

	async function syncRun(
		steamId: string,
		runId: string,
		depth: number,
		at: number,
		playlistId = "gauntlet",
		seed?: string,
		invalid = false
	) {
		sequence += 1;
		setSystemTime(new Date(at));
		const response = await request(
			"/api/renown/server-sync",
			json(
				"POST",
				{
					contracts: [],
					map: "mvm_decoy",
					mode: "expedition",
					playlistId,
					run: {
						classId: "soldier",
						completed: false,
						depth,
						ducksEarned: Math.min(5, Math.floor(depth / 5)),
						durationSeconds: depth * 90,
						missionId: "mvm_decoy",
						runId,
						...(invalid ? { invalid } : {}),
						...(seed ? { seed } : {}),
						stars: Math.min(5, Math.floor(depth / 5)),
						wave: depth + 1,
						waveStars: [],
					},
					sequence,
					serverId: "teufort-01",
					stats: {
						gauntletBestDepth: depth,
						gauntletRuns: 1,
						perksPicked: depth,
					},
					steamId,
					syncedAt: new Date(at).toISOString(),
					xp,
				},
				true
			)
		);
		expect(response.status).toBe(202);
	}

	test("lists the deepest runs of the week and of all time, with their squads", async () => {
		const lastWeek = START - 7 * 86_400_000;
		await syncRun(ada.steamId, "run-old", 21, lastWeek);
		await syncRun(ada.steamId, "run-today", 12, START + 60_000);
		await syncRun(ben.steamId, "run-today", 9, START + 120_000);
		await syncRun(
			ben.steamId,
			"run-expedition",
			40,
			START + 180_000,
			"expeditions"
		);
		const rows = database.documents("renown_run_sessions");
		expect(
			rows.find(
				(row) => row.runId === "run-today" && row.steamId === ben.steamId
			)?.depth
		).toBe(9);
		expect(
			rows.find((row) => row.runId === "run-expedition")?.depth
		).toBeUndefined();
		// Gauntlet waves stay off the map's wave record board.
		expect(
			database
				.documents("renown_leaderboard_entries")
				.filter((row) => row.steamId === ada.steamId && row.scope === "wave")
		).toEqual([]);

		const response = await request("/api/renown/gauntlet/board");
		expect(response.status).toBe(200);
		const board = (await response.json()) as GauntletBoardAnswer;
		expect(board.dayKey).toBe("week-2969");
		expect(board.today.map((run) => [run.key, run.depth, run.stars])).toEqual([
			["teufort-01:run-today", 12, 2],
		]);
		expect(board.today[0]?.squad.map((merc) => merc.steamId)).toEqual([
			ada.steamId,
			ben.steamId,
		]);
		expect(board.allTime.map((run) => run.depth)).toEqual([21, 12]);
	});

	test("a run a cheat was used in is on no board", async () => {
		// A week later, so no other test's board is still in memory.
		const at = START + 7 * 86_400_000;
		await syncRun(ada.steamId, "run-fair", 10, at);
		await syncRun(
			ben.steamId,
			"run-cheat",
			40,
			at + 1000,
			"gauntlet",
			undefined,
			true
		);
		const board = (await (
			await request("/api/renown/gauntlet/board")
		).json()) as GauntletBoardAnswer;
		expect(board.today.map((run) => run.key)).toEqual(["teufort-01:run-fair"]);
		expect(board.allTime.map((run) => run.key)).toEqual([
			"teufort-01:run-fair",
		]);
	});

	test("a tie goes to the squad that got there first, however long it played on", async () => {
		// Two weeks later, so no other test's board is still in memory.
		const at = START + 14 * 86_400_000;
		await syncRun(ada.steamId, "run-first", 9, at);
		await syncRun(ada.steamId, "run-first", 10, at + 60_000);
		await syncRun(ben.steamId, "run-second", 10, at + 120_000);
		// Lost wave 11 a while later: still 10 waves cleared.
		await syncRun(ada.steamId, "run-first", 10, at + 600_000);
		const row = database
			.documents("renown_run_sessions")
			.find((session) => session.runId === "run-first");
		expect(row?.depthAt).toEqual(new Date(at + 60_000));
		const board = (await (
			await request("/api/renown/gauntlet/board")
		).json()) as GauntletBoardAnswer;
		expect(board.today.map((run) => run.key)).toEqual([
			"teufort-01:run-first",
			"teufort-01:run-second",
		]);
	});

	test("keeps the seed of a generated mission and lists only that seed's runs", async () => {
		const seed = encodeGauntletSeed(2, 1, 123_456).code;
		await syncRun(ada.steamId, "run-plain", 14, START + 60_000);
		await syncRun(
			ada.steamId,
			"run-seeded",
			8,
			START + 120_000,
			"gauntlet",
			seed
		);
		await syncRun(
			ben.steamId,
			"run-seeded",
			8,
			START + 180_000,
			"gauntlet",
			seed
		);
		await syncRun(
			ben.steamId,
			"run-other",
			6,
			START + 240_000,
			"expeditions",
			seed
		);
		const rows = database.documents("renown_run_sessions");
		expect(rows.find((row) => row.runId === "run-other")?.seed).toBeUndefined();

		const all = (await (
			await request("/api/renown/gauntlet/board")
		).json()) as GauntletBoardAnswer;
		expect(all.seed).toBeNull();
		expect(all.today.map((run) => [run.key, run.seed])).toEqual([
			["teufort-01:run-plain", null],
			["teufort-01:run-seeded", seed],
		]);

		const typed = `${seed.slice(0, 4).toLowerCase()}-${seed.slice(4)}`;
		const response = await request(`/api/renown/gauntlet/board?seed=${typed}`);
		expect(response.status).toBe(200);
		const only = (await response.json()) as GauntletBoardAnswer;
		expect(only.seed).toBe(seed);
		expect(only.today.map((run) => run.key)).toEqual(["teufort-01:run-seeded"]);
		expect(only.allTime.map((run) => run.key)).toEqual([
			"teufort-01:run-seeded",
		]);
		expect((await request("/api/renown/gauntlet/board?seed=nope")).status).toBe(
			400
		);
	});
});

describe("generated Gauntlet mission", () => {
	const seed = encodeGauntletSeed(4, 2, 987_654).code;

	test("a seed gives the same popfile every time", async () => {
		const first = await request(
			`/api/renown/gauntlet/mission.pop?map=mvm_decoy&seed=${seed}`
		);
		expect(first.status).toBe(200);
		expect(first.headers.get("X-Renown-Seed")).toBe(seed);
		expect(first.headers.get("X-Renown-Popfile")).toBe(
			`mvm_decoy_gauntlet_${seed.toLowerCase()}`
		);
		expect(first.headers.get("Cache-Control")).toContain("immutable");
		const text = await first.text();
		expect(text.startsWith(`// renown-gauntlet v1 ${seed} mvm_decoy 30`)).toBe(
			true
		);
		const again = await request(
			`/api/renown/gauntlet/mission.pop?map=MVM_DECOY&seed=${seed}`
		);
		expect(await again.text()).toBe(text);
	});

	test("rolls a new seed for the squad and the mission's tier", async () => {
		const response = await request(
			"/api/renown/gauntlet/mission.pop?map=mvm_coaltown&mission=mvm_coaltown_expert1&mercs=5"
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		const rolled = parseGauntletSeed(
			response.headers.get("X-Renown-Seed") ?? ""
		);
		expect(rolled?.mercs).toBe(5);
		expect(rolled?.tier).toBe(3);
	});

	test("refuses maps it does not cover, bad seeds and bad squads", async () => {
		const answers = await Promise.all(
			[
				`map=mvm_example&seed=${seed}`,
				"map=mvm_decoy&seed=hello",
				"map=mvm_decoy&mercs=0",
				"map=mvm_decoy&mercs=7",
				"map=mvm_decoy",
			].map((query) =>
				request(`/api/renown/gauntlet/mission.pop?${query}`).then(
					(response) => response.status
				)
			)
		);
		expect(answers).toEqual([422, 400, 400, 400, 400]);
	});
});
