import { beforeEach, describe, expect, test } from "bun:test";
import {
	CLASS_STAT_KEYS,
	isClassStatKey,
	MVM_STAT_KEYS,
	RUN_STAT_KEYS,
} from "@renown/game-data";
import { z } from "zod";

import {
	database,
	defaultPayload,
	defaultRun,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { STAT_TOTALS } from "./stat-totals-store";
import recordedJson from "./test-helpers/plugin-sync-stats.json";

// The MvM stats from the game plugin to a board row. The recorded payload is
// the sync's "stats" and "run.scoreboard" as the plugin builds them, written
// by its self-test (mvm_stats_tests.inc RenownTest_MvmStatsSyncPayload) on a
// TF2 server. Here it goes through the sync route's schema, into the merc's
// and the community's totals (stat-totals-store.ts), and out of the stat
// board, the merc's sheet and the "All mercs" totals.

useRenownRoutes();

const recorded = z
	.object({
		run: z
			.object({
				scoreboard: z.partialRecord(
					z.enum(RUN_STAT_KEYS),
					z.number().int().nonnegative()
				),
			})
			.strict(),
		stats: z.record(z.string(), z.number().int().nonnegative()),
	})
	.strict()
	.parse(recordedJson);

const steamId = defaultPayload.steamId;
const headers = { authorization: `Bearer ${syncToken}` };
const sync = (sequence: number, stats: Record<string, number>) =>
	postJson(
		"/api/renown/server-sync",
		makePayload({
			run: { ...defaultRun, scoreboard: recorded.run.scoreboard },
			sequence,
			stats,
		}),
		headers
	);

async function readJson(path: string): Promise<unknown> {
	const response = await request(path);
	expect(response.status).toBe(200);
	return await response.json();
}

describe("MvM stats from the plugin's sync to the boards", () => {
	beforeEach(resetRouteInvariants);

	test("the recorded payload has every MvM stat and every run scoreboard column", () => {
		for (const key of MVM_STAT_KEYS) {
			expect(recorded.stats[key]).toBeGreaterThan(0);
		}
		expect(Object.keys(recorded.run.scoreboard).sort()).toEqual(
			[...RUN_STAT_KEYS].sort()
		);
	});

	// First of the sheet reads: the API keeps every merc's class stats for a
	// short while, so the mercs below stay known to the later tests.
	test("the sheet says where the merc stands in each class stat", async () => {
		const milked = recorded.stats.robotsMilked ?? 0;
		database.seed(STAT_TOTALS, [
			{ career: { robotsMilked: milked + 1 }, steamId: "76561198000000071" },
			{ career: { robotsMilked: milked - 1 }, steamId: "76561198000000072" },
			// As many as the merc: the boards put the lower Steam ID first.
			{ career: { robotsMilked: milked }, steamId: "76561197000000073" },
			// Without the stat, not one of the field.
			{ career: { headshots: 1 }, steamId: "76561198000000074" },
		]);
		const answer = await sync(1, recorded.stats);
		expect(answer.status).toBe(202);
		// The plugin sends the class stats once it has read this.
		expect(await answer.json()).toMatchObject({ classStats: true });
		expect(
			await readJson(`/api/renown/stats/player/${steamId}`)
		).toMatchObject({
			career: { robotsMilked: milked },
			classRanks: {
				career: {
					headshots: { of: 2, rank: 1 },
					robotsMilked: { of: 4, rank: 3 },
				},
				season: { robotsMilked: { of: 1, rank: 1 } },
			},
		});
	});

	test("an older plugin sends no class stats, and they start with the first report of them", async () => {
		const older = Object.fromEntries(
			Object.entries(recorded.stats).filter(([key]) => !isClassStatKey(key))
		);
		expect(Object.keys(recorded.stats).length).toBe(
			Object.keys(older).length + CLASS_STAT_KEYS.length
		);
		expect((await sync(1, older)).status).toBe(202);
		expect((await sync(2, { ...older, robotsMilked: 6 })).status).toBe(202);
		// Left out again, as after a sync that failed: the next report that
		// has the stat adds only what is new.
		expect((await sync(3, older)).status).toBe(202);
		expect((await sync(4, { ...older, robotsMilked: 9 })).status).toBe(202);
		const [totals] = database.documents(STAT_TOTALS);
		expect(totals).toMatchObject({
			career: { robotsMilked: 9, tankDamage: older.tankDamage },
		});
	});

	test("two syncs add up on the board, the sheet and All mercs; a replay adds nothing", async () => {
		const tankDamage = recorded.stats.tankDamage ?? 0;
		expect((await sync(1, recorded.stats)).status).toBe(202);
		const grown = { ...recorded.stats, tankDamage: tankDamage + 250 };
		expect((await sync(2, grown)).status).toBe(202);
		// The same report again, as after a lost answer: refused, nothing added.
		expect((await sync(2, grown)).status).toBe(409);

		const total = tankDamage + 250;
		const board = "/api/renown/stats/board?stat=tankDamage";
		const row = { rank: 1, steamId, value: total };
		expect(await readJson(`${board}&scope=career`)).toMatchObject({
			rows: [row],
			scope: "career",
			stat: "tankDamage",
		});
		expect(await readJson(`${board}&scope=season`)).toMatchObject({
			rows: [row],
		});
		const career = {
			supportPoints: recorded.stats.supportPoints,
			tankDamage: total,
		};
		const sheet = await readJson(`/api/renown/stats/player/${steamId}`);
		expect(sheet).toMatchObject({
			career,
			season: { tankDamage: total },
			steamId,
		});
		expect(await readJson("/api/renown/stats/community")).toMatchObject({
			career: { tankDamage: total },
			mercs: 1,
		});

		// The run's scoreboard is kept for the match report.
		const [session] = database.documents("renown_run_sessions");
		expect(session?.scoreboard).toEqual(recorded.run.scoreboard);
	});
});
