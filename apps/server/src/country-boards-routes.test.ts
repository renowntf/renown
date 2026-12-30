import { describe, expect, test } from "bun:test";
import type {
	NationsAnswer,
	TimerBoard,
	TimerRanking,
} from "@renown/game-data";
import { Effect } from "effect";

import { ApiError } from "./errors";
import {
	countries,
	database,
	json,
	request,
	row,
	START,
	sid,
	useCountryRoutes,
} from "./country-routes-harness";

// The nations board and the timed boards by country. A merc's own country
// setting is in country-setting-routes.test.ts.
// Example data only: the mercs, countries, servers and dates are made up (harness).

useCountryRoutes();

const { sharedRead } = await import("./shared-read");

describe("Boards asked for at the same moment", () => {
	test("requests for the same board share one read, and nothing is kept", async () => {
		const gate = Promise.withResolvers<void>();
		let reads = 0;
		const read = sharedRead(({ scope }: { scope: string }) =>
			Effect.promise(async () => {
				reads += 1;
				const mine = reads;
				await gate.promise;
				return `${scope} ${mine}`;
			})
		);
		const waiting = Promise.all(
			["career", "career", "wave"].map((scope) =>
				Effect.runPromise(read({ scope }))
			)
		);
		gate.resolve();
		const [first, second, other] = await waiting;
		expect(second).toBe(first as string);
		expect(other).toStartWith("wave");
		expect(reads).toBe(2);
		expect(await Effect.runPromise(read({ scope: "career" }))).toBe("career 3");
	});

	test("a refusal goes to everyone who waited, and the next request reads again", async () => {
		let reads = 0;
		const read = sharedRead((_query: { scope: string }) =>
			Effect.suspend(() => {
				reads += 1;
				return reads === 1
					? Effect.fail(new ApiError({ message: "Away", status: 503 }))
					: Effect.succeed("board");
			})
		);
		const refused = () =>
			Effect.runPromise(Effect.flip(read({ scope: "career" })));
		const answers = await Promise.all([refused(), refused()]);
		expect(answers.map(({ status }) => status)).toEqual([503, 503]);
		expect(reads).toBe(1);
		expect(await Effect.runPromise(read({ scope: "career" }))).toBe("board");
	});

	test("a country without mercs has an empty board", async () => {
		database.seed("renown_leaderboard_entries", [row(1, 10)]);
		const board = await json<{ entries: unknown[] }>(
			"/api/renown/leaderboards?scope=career&country=NZ"
		);
		expect(board.entries).toEqual([]);
	});
});

describe("Nations board", () => {
	test("adds up each country's ten best and ranks only countries with three", async () => {
		const rows = [
			// Twelve Singaporeans: only the best ten count.
			...Array.from({ length: 12 }, (_, index) => row(100 + index, 10)),
			// Three Germans, far better each.
			row(200, 50),
			row(201, 40),
			row(202, 30),
			// Two New Zealanders: not ranked.
			row(300, 99),
			row(301, 99),
			// A hidden merc counts nowhere.
			row(400, 500),
		];
		database.seed("renown_leaderboard_entries", rows);
		const seeded: Record<number, { site?: string; steam?: string }> = {
			200: { steam: "DE" },
			201: { steam: "DE" },
			202: { site: "DE" },
			300: { steam: "NZ" },
			301: { steam: "NZ" },
			400: { site: "hidden", steam: "DE" },
		};
		for (let n = 100; n < 112; n += 1) {
			seeded[n] = { steam: "SG" };
		}
		countries(seeded);
		const response = await request(
			"/api/renown/leaderboards/countries?scope=career"
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toContain("public");
		const answer = (await response.json()) as NationsAnswer;
		expect(answer).toMatchObject({
			minMercs: 3,
			scope: "career",
			scoreRule: "value",
			topMercs: 10,
		});
		expect(
			answer.nations.map((nation) => [
				nation.rank,
				nation.country,
				nation.score,
				nation.mercs,
			])
		).toEqual([
			[1, "DE", 120, 3],
			[2, "SG", 100, 12],
		]);
		expect(answer.nations[0]?.top).toEqual({
			displayName: "Merc 200",
			steamId: sid(200),
			unit: "level",
			value: 50,
		});
		// The public answer never says where a code came from.
		expect(JSON.stringify(answer)).not.toContain('steam"');
		expect(JSON.stringify(answer)).not.toContain("site");
	});

	test("a merc counts with the level they have now, as on the board itself", async () => {
		database.seed(
			"renown_leaderboard_entries",
			[1, 2, 3, 4].map((n) => row(n, 10))
		);
		countries({
			1: { steam: "SG" },
			2: { steam: "SG" },
			3: { steam: "SG" },
		});
		// More XP since the last sync wrote their row.
		database.seed("renown_server_progress", [
			{
				serverId: "teufort-01",
				steamId: sid(1),
				syncedAt: new Date(START),
				xp: { career: 5_000_000, season: 0 },
			},
		]);
		const board = await json<{ entries: { steamId: string; value: number }[] }>(
			"/api/renown/leaderboards?scope=career"
		);
		const now = board.entries.find((entry) => entry.steamId === sid(1))?.value;
		expect(now).toBeGreaterThan(10);
		const { nations } = await json<NationsAnswer>(
			"/api/renown/leaderboards/countries?scope=career"
		);
		expect(nations).toHaveLength(1);
		expect(nations[0]).toMatchObject({
			country: "SG",
			mercs: 3,
			score: (now ?? 0) + 20,
			top: { steamId: sid(1), value: now },
		});
	});

	test("scores clear times against each mission's record", async () => {
		const clear = {
			mapId: "mvm_decoy",
			mode: "rift",
			scope: "mission",
			unit: "seconds",
		};
		database.seed("renown_leaderboard_entries", [
			row(1, 600, clear),
			row(2, 1200, clear),
			row(3, 1200, clear),
			row(4, 600, { ...clear, mode: "aot" }),
		]);
		countries({
			1: { steam: "SG" },
			2: { steam: "SG" },
			3: { steam: "SG" },
			4: { steam: "SG" },
		});
		const mission = await json<NationsAnswer>(
			"/api/renown/leaderboards/countries?scope=mission&map=mvm_decoy&mode=rift"
		);
		expect(mission.scoreRule).toBe("pace");
		// The rift record (600 s) scores 1000, twice as slow 500: three mercs
		// are enough to rank. The AOT clear is another board.
		expect(mission.nations).toEqual([
			expect.objectContaining({
				country: "SG",
				mercs: 3,
				rank: 1,
				score: 2000,
			}),
		]);
		const map = await json<NationsAnswer>(
			"/api/renown/leaderboards/countries?scope=map&map=mvm_decoy"
		);
		expect(map.nations[0]).toMatchObject({
			country: "SG",
			mercs: 4,
			score: 3000,
		});
		expect(
			(await request("/api/renown/leaderboards/countries?scope=map")).status
		).toBe(400);
		expect(
			(await request("/api/renown/leaderboards/countries?scope=nope")).status
		).toBe(400);
	});
});

describe("Timed boards by country", () => {
	function pb(n: number, timeMs: number) {
		return {
			_id: `pb-${n}`,
			bestSegmentsMs: [timeMs],
			category: "any",
			displayName: `Merc ${n}`,
			finishedAt: new Date(START - 1000 + n).toISOString(),
			firstSeenAt: new Date(START),
			mapId: "mvm_decoy",
			missionId: "mvm_decoy_advanced",
			period: "all",
			runId: `teufort-01:run-${n}`,
			splitsMs: [timeMs],
			steamId: sid(n),
			timeMs,
			track: "mission",
			updatedAt: new Date(START),
		};
	}

	test("the board and the points ranking filter by country and carry flags", async () => {
		database.seed("renown_timer_pbs", [
			pb(1, 1000),
			pb(2, 2000),
			pb(3, 3000),
			pb(4, 4000),
		]);
		countries({
			2: { steam: "SG" },
			3: { site: "hidden", steam: "SG" },
			4: { site: "SG" },
		});
		const base =
			"/api/renown/timer/board?missionId=mvm_decoy_advanced&track=mission";
		const all = await json<TimerBoard>(base);
		expect(all.rows.map((entry) => entry.squad[0]?.country)).toEqual([
			null,
			"SG",
			null,
			"SG",
		]);
		const sg = await json<TimerBoard>(`${base}&country=SG`);
		expect(
			sg.rows.map((entry) => [entry.place, entry.squad[0]?.steamId])
		).toEqual([
			[1, sid(2)],
			[2, sid(4)],
		]);
		const ranking = await json<TimerRanking>(
			"/api/renown/timer/ranking?country=SG"
		);
		expect(
			ranking.rows.map((entry) => [entry.place, entry.steamId, entry.country])
		).toEqual([
			[1, sid(2), "SG"],
			[2, sid(4), "SG"],
		]);
		const nations = await json<NationsAnswer>(
			"/api/renown/leaderboards/countries?scope=timer&mission=mvm_decoy_advanced&track=mission"
		);
		expect(nations.scoreRule).toBe("points");
		// Two Singaporeans show a flag: fewer than three, so no nation yet.
		expect(nations.nations).toEqual([]);
	});
});
