import { describe, expect, test } from "bun:test";
import type {
	StatBoardAnswer,
	TimerBoard,
	TimerRanking,
} from "@renown/game-data";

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

// Every board by player region (region-store.ts): only the region's mercs,
// ranked from 1; a merc who hides their country is in no region.
// Example data only: the mercs, countries, servers and dates are made up (harness).

useCountryRoutes();

/** Mercs 2 and 4 are in Southeast Asia, 3 hides it, 5 is in Europe. */
function seedCountries(): void {
	countries({
		2: { steam: "SG" },
		3: { site: "hidden", steam: "SG" },
		4: { site: "MY" },
		5: { steam: "DE" },
	});
}

interface Entries {
	entries: { rank: number; steamId: string }[];
	region?: string;
}

function placesOf(answer: Entries): [number, string][] {
	return answer.entries.map((entry) => [entry.rank, entry.steamId]);
}

describe("Boards by region", () => {
	test("a leaderboard ranks only the region's mercs", async () => {
		database.seed("renown_leaderboard_entries", [
			row(1, 50),
			row(2, 40),
			row(3, 30),
			row(4, 20),
			row(5, 10),
		]);
		seedCountries();
		const base = "/api/renown/leaderboards?scope=career";
		expect((await json<Entries>(base)).entries).toHaveLength(5);
		const sea = await json<Entries>(`${base}&region=sea`);
		expect(sea.region).toBe("sea");
		expect(placesOf(sea)).toEqual([
			[1, sid(2)],
			[2, sid(4)],
		]);
		// A country and a region together: the mercs in both.
		expect(
			placesOf(await json<Entries>(`${base}&region=sea&country=MY`))
		).toEqual([[1, sid(4)]]);
		expect(
			placesOf(await json<Entries>(`${base}&region=europe&country=MY`))
		).toEqual([]);
		expect(placesOf(await json<Entries>(`${base}&region=africa`))).toEqual([]);
		expect((await request(`${base}&region=mars`)).status).toBe(400);
	});

	test("a level board picks the region before it cuts the top", async () => {
		database.seed(
			"renown_levels",
			[1, 2, 3, 4, 5].map((n) => ({
				_id: sid(n),
				paid: [],
				servers: {
					"teufort-01": {
						at: new Date(START),
						classSeconds: {},
						classXp: { pyro: 90_000 - n * 10_000 },
					},
				},
				steamId: sid(n),
				updatedAt: new Date(START),
			}))
		);
		seedCountries();
		const base = "/api/renown/leaderboards?scope=class&class=pyro";
		expect((await json<Entries>(base)).entries).toHaveLength(5);
		expect(placesOf(await json<Entries>(`${base}&region=sea`))).toEqual([
			[1, sid(2)],
			[2, sid(4)],
		]);
	});

	test("a timed board and the points ranking take the region", async () => {
		database.seed(
			"renown_timer_pbs",
			[1, 2, 3, 4, 5].map((n) => ({
				_id: `pb-${n}`,
				bestSegmentsMs: [n * 1000],
				category: "any",
				displayName: `Merc ${n}`,
				finishedAt: new Date(START - 1000 + n).toISOString(),
				firstSeenAt: new Date(START),
				mapId: "mvm_decoy",
				missionId: "mvm_decoy_advanced",
				period: "all",
				runId: `teufort-01:run-${n}`,
				splitsMs: [n * 1000],
				steamId: sid(n),
				timeMs: n * 1000,
				track: "mission",
				updatedAt: new Date(START),
			}))
		);
		seedCountries();
		const base =
			"/api/renown/timer/board?missionId=mvm_decoy_advanced&track=mission";
		const sea = await json<TimerBoard>(`${base}&region=sea`);
		expect(
			sea.rows.map((entry) => [entry.place, entry.squad[0]?.steamId])
		).toEqual([
			[1, sid(2)],
			[2, sid(4)],
		]);
		const none = await json<TimerBoard>(`${base}&region=africa`);
		expect(none).toMatchObject({ rows: [], total: 0 });
		const ranking = await json<TimerRanking>(
			"/api/renown/timer/ranking?region=sea"
		);
		expect(ranking.rows.map((entry) => [entry.place, entry.steamId])).toEqual([
			[1, sid(2)],
			[2, sid(4)],
		]);
		expect(
			await json<TimerRanking>("/api/renown/timer/ranking?region=africa")
		).toMatchObject({ ranked: 0, rows: [] });
		expect((await request(`${base}&region=mars`)).status).toBe(400);
	});

	test("a stat board keeps each region's answer apart", async () => {
		database.seed(
			"renown_stat_totals",
			[1, 2, 3, 4, 5].map((n) => ({
				_id: sid(n),
				career: { tankDamage: 6000 - n * 1000 },
				steamId: sid(n),
				updatedAt: new Date(START),
			}))
		);
		seedCountries();
		const base = "/api/renown/stats/board?stat=tankDamage&scope=career";
		const steamIds = async (path: string) =>
			(await json<StatBoardAnswer>(path)).rows.map((entry) => entry.steamId);
		expect(await steamIds(base)).toHaveLength(5);
		expect(await steamIds(`${base}&region=sea`)).toEqual([sid(2), sid(4)]);
		expect(await steamIds(`${base}&region=europe`)).toEqual([sid(5)]);
		expect(await steamIds(base)).toHaveLength(5);
	});
});
