import { describe, expect, test } from "bun:test";

import type { RenownSyncPayload } from "./renown-sync-schema";
import {
	ada,
	ben,
	type Merc,
	request,
	runOf,
	signIn,
	squadOf,
	sync,
	useSquadRoutes,
} from "./squad-routes-harness";

// Canteens by kind (game-data canteens.ts) from the plugin's sync to the
// match report and the merc's stats, and a plugin from before the kinds,
// whose runs have the scoreboard's totals alone. Example data only.

useSquadRoutes();

type Run = NonNullable<RenownSyncPayload["run"]>;
type Canteens = NonNullable<Run["canteens"]>;

const ADA: Canteens = {
	bots: { shared: {}, used: { uber: 2 } },
	shared: { crits: 1 },
	used: { crits: 3, uber: 1 },
	waves: [
		{ shared: {}, used: { uber: 1 }, wave: 1 },
		{ shared: { crits: 1 }, used: { crits: 3 }, wave: 2 },
	],
};
const BEN: Canteens = {
	bots: { shared: {}, used: { uber: 1 } },
	shared: {},
	used: { ammo: 2 },
	waves: [{ shared: {}, used: { ammo: 2 }, wave: 2 }],
};

async function readMatch(runId: string): Promise<Record<string, unknown>> {
	const response = await request(`/api/renown/match?runId=${runId}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Record<string, unknown>;
}

async function readSheet(merc: Merc): Promise<Record<string, unknown>> {
	const response = await request(`/api/renown/stats/player/${merc.steamId}`);
	expect(response.status).toBe(200);
	return (await response.json()) as Record<string, unknown>;
}

describe("Canteens by kind", () => {
	test("the sync's answer tells the plugin that it may send them", async () => {
		const answer = await sync(ada, { run: runOf("run-a") });
		expect(answer.status).toBe(202);
		expect(await answer.json()).toMatchObject({ canteenKinds: true });
	});

	test("the match report has them for the run, each merc and the bots", async () => {
		const scoreboard = { canteensShared: 1, canteensUsed: 4 };
		const run = runOf("run-a", { canteens: ADA, scoreboard });
		expect((await sync(ada, { run })).status).toBe(202);
		await sync(ben, {
			run: runOf("run-a", { canteens: BEN, scoreboard: { canteensUsed: 2 } }),
		});
		signIn(ada);
		const answer = await readMatch("run-a");
		expect(answer.run).toMatchObject({ canteens: ADA, scoreboard });
		// Every merc reports the same bots: counted once, not added up.
		expect(answer.botCanteens).toEqual({ shared: {}, used: { uber: 2 } });
		const squad = await squadOf("run-a");
		const tallyOf = (merc: Merc) =>
			squad.find((entry) => entry.playerId === merc.steamId)?.canteens;
		const { bots: _bots, ...kinds } = ADA;
		expect(tallyOf(ada)).toEqual({ kinds, shared: 1, used: 4 });
		expect(tallyOf(ben)).toMatchObject({
			kinds: { used: { ammo: 2 } },
			shared: 0,
			used: 2,
		});
	});

	test("an older plugin's run has the totals and no kinds", async () => {
		const scoreboard = { canteensShared: 2, canteensUsed: 6 };
		const answer = await sync(ada, { run: runOf("run-old", { scoreboard }) });
		expect(answer.status).toBe(202);
		signIn(ada);
		const match = await readMatch("run-old");
		expect(match.run).toMatchObject({ scoreboard });
		expect(match.run).not.toHaveProperty("canteens");
		expect(match).not.toHaveProperty("botCanteens");
		const [merc] = await squadOf("run-old");
		expect(merc?.canteens).toEqual({ shared: 2, used: 6 });
		expect(await readSheet(ada)).not.toHaveProperty("canteens");
	});

	test("the merc's stats add up every run that counted kinds", async () => {
		await sync(ada, { run: runOf("run-a", { canteens: ADA }) });
		// The same run reported again replaces its counts.
		await sync(ada, { run: runOf("run-a", { canteens: ADA }) });
		await sync(ada, {
			run: runOf("run-b", {
				canteens: { ...BEN, shared: { crits: 2 }, used: { crits: 1 } },
			}),
		});
		await sync(ada, {
			run: runOf("run-old", { scoreboard: { canteensUsed: 9 } }),
		});
		await sync(ben, { run: runOf("run-a", { canteens: BEN }) });
		expect((await readSheet(ada)).canteens).toEqual({
			shared: { crits: 3 },
			used: { crits: 4, uber: 1 },
		});
	});

	test("a kind nobody knows is refused, and nothing of it is kept", async () => {
		const canteens = { ...ADA, used: { beer: 1 } } as unknown as Canteens;
		const run = runOf("run-a", { canteens });
		expect((await sync(ada, { run })).status).not.toBe(202);
		expect(await readSheet(ada)).not.toHaveProperty("canteens");
	});
});
