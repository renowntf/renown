import { describe, expect, test } from "bun:test";
import {
	missionWavePars,
	type TimedRunMerc,
	type TimerRunDetail,
} from "@renown/game-data";

import {
	ada,
	ben,
	cy,
	database,
	getJson,
	lateJoiner,
	MISSION,
	postRun,
	run,
	runBody,
	squadOf,
	useTimerRoutes,
} from "./timer-routes-harness";

useTimerRoutes();

/** The five-star time the API works out for a squad of this size. */
function fiveStars(squad: readonly TimedRunMerc[]): number {
	return (missionWavePars(MISSION, squad.length) ?? []).reduce(
		(total, par) => total + par,
		0
	);
}

function grants() {
	return database.documents("renown_xp_grants");
}

describe("Elite XP", () => {
	test("each merc in from the start is owed it once", async () => {
		const squad = [...squadOf(ada, ben), lateJoiner(cy)];
		const fiveStarSeconds = fiveStars(squad);
		const body = runBody((fiveStarSeconds - 60) * 1000, squad, {
			fiveStarSeconds,
		});
		const first = await postRun(body);
		expect(first.status).toBe(201);
		expect(first.data.eliteXp).toEqual({
			fiveStarSeconds,
			secondsSaved: 60,
			steamIds: [ada.steamId, ben.steamId],
			xp: 120,
		});
		const again = await postRun(body);
		expect(again.status).toBe(202);
		expect(again.data.eliteXp).toEqual(first.data.eliteXp);

		expect(grants()).toHaveLength(2);
		for (const merc of [ada, ben]) {
			expect(grants()).toContainEqual(
				expect.objectContaining({
					_id: `elite-xp:${first.data.runId}:${merc.steamId}`,
					paidAt: null,
					source: "elite-xp",
					steamId: merc.steamId,
					xp: 120,
				})
			);
		}
		const detail = await getJson<TimerRunDetail>(
			`/api/renown/timer/runs/${encodeURIComponent(first.data.runId)}`
		);
		expect(detail.eliteXp).toEqual({
			fiveStarSeconds,
			secondsSaved: 60,
			xp: 120,
		});
	});

	test("a game server cannot raise it with a longer five-star time", async () => {
		const squad = squadOf(ada);
		const own = fiveStars(squad);
		const answer = await run((own - 10) * 1000, squad, {
			fiveStarSeconds: own + 3000,
		});
		expect(answer.eliteXp?.xp).toBe(20);
	});

	test("Admin's rate and limit are the ones used", async () => {
		database.seed("renown_game_config", [
			{
				_id: "current",
				tunables: { playXp: { eliteLimit: 50, elitePerSecond: 1 } },
			},
		]);
		const squad = squadOf(ada);
		const fiveStarSeconds = fiveStars(squad);
		const near = await run((fiveStarSeconds - 30) * 1000, squad, {
			fiveStarSeconds,
		});
		expect(near.eliteXp?.xp).toBe(30);
		const far = await run((fiveStarSeconds - 90) * 1000, squad, {
			fiveStarSeconds,
		});
		expect(far.eliteXp?.xp).toBe(50);
	});

	test("no Elite XP for a slower run, an older plugin or an invalid run", async () => {
		const squad = squadOf(ada);
		const fiveStarSeconds = fiveStars(squad);
		const fast = (fiveStarSeconds - 60) * 1000;
		const answers = [
			await run((fiveStarSeconds + 5) * 1000, squad, { fiveStarSeconds }),
			await run(fast, squad),
			await run(fast, squad, {
				fiveStarSeconds,
				invalid: { reason: "cash", wave: 2 },
			}),
		];
		for (const answer of answers) {
			expect(answer.eliteXp).toBeUndefined();
		}
		expect(grants()).toHaveLength(0);
	});
});
