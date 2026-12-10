import { beforeEach, describe, expect, test } from "bun:test";
import { MVM_STAT_KEYS, RUN_STAT_KEYS } from "@renown/game-data";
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
