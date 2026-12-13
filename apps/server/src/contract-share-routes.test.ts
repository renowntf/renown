import { beforeEach, describe, expect, test } from "bun:test";
import { BAR_EARNINGS } from "@renown/game-data";

import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// One merc on two game servers: the sync answer hands each server the counts
// the other is ahead on, the site shows the best of them, and a sync pays
// the Australium bars its play earned, once. Example data only: the merc,
// servers and counts below are made up.

useRenownRoutes();

interface SyncAnswer {
	barsEarned: number;
	contractShare: { id: string; period: number; progress: number }[];
}

async function sync(
	overrides: Parameters<typeof makePayload>[0]
): Promise<SyncAnswer> {
	const response = await postJson(
		"/api/renown/server-sync",
		makePayload(overrides),
		{ authorization: `Bearer ${syncToken}` }
	);
	expect(response.status).toBe(202);
	return (await response.json()) as SyncAnswer;
}

const killFeed = (progress: number) => [
	{ completed: false, id: "season-kill-feed", period: 1, progress },
];

describe("Contract counts across game servers", () => {
	beforeEach(resetRouteInvariants);

	test("a second server gets the first one's count, and not back", async () => {
		const first = await sync({
			contracts: killFeed(42),
			sequence: 1,
			serverId: "teufort-01",
		});
		expect(first.contractShare).toEqual([]);

		const second = await sync({
			contracts: killFeed(10),
			sequence: 2,
			serverId: "expeditions-01",
		});
		expect(second.contractShare).toEqual([
			{ id: "season-kill-feed", period: 1, progress: 42 },
		]);

		// The first server is ahead: nothing to raise there.
		const again = await sync({
			contracts: killFeed(43),
			sequence: 3,
			serverId: "teufort-01",
		});
		expect(again.contractShare).toEqual([]);
	});

	test("last period's count is not shared", async () => {
		await sync({
			contracts: killFeed(42),
			sequence: 1,
			serverId: "teufort-01",
		});
		const second = await sync({
			contracts: [
				{ completed: false, id: "season-kill-feed", period: 2, progress: 1 },
			],
			sequence: 2,
			serverId: "expeditions-01",
		});
		expect(second.contractShare).toEqual([]);
	});

	test("the portal shows the best count of any server", async () => {
		await sync({
			contracts: killFeed(42),
			sequence: 1,
			serverId: "teufort-01",
		});
		await sync({
			contracts: killFeed(10),
			sequence: 2,
			serverId: "expeditions-01",
		});
		database.seed("account", [
			{
				accountId: defaultPayload.steamId,
				providerId: "steam",
				userId: "merc-two-servers",
			},
		]);
		setSession({ user: { id: "merc-two-servers", name: "Two servers" } });
		const response = await request("/api/renown/portal");
		expect(response.status).toBe(200);
		const snapshot = (await response.json()) as {
			seasonContracts: { id: string; progress?: number }[];
		};
		expect(
			snapshot.seasonContracts.find(
				(contract) => contract.id === "season-kill-feed"
			)?.progress
		).toBe(42);
	});

	test("a sync pays its play's bars once", async () => {
		// The harness run cleared 4 waves; season level 18 passed level 10.
		const first = await sync({ sequence: 1 });
		expect(first.barsEarned).toBe(
			4 * BAR_EARNINGS.wave + BAR_EARNINGS.tenSeasonLevels
		);
		// The same run and level again pay nothing new; the first sync's daily
		// duty punch (a reward grant) may be credited with the next one.
		await sync({ sequence: 2 });
		expect((await sync({ sequence: 3 })).barsEarned).toBe(0);
		const keys = database
			.documents("renown_bar_ledger")
			.map((entry) => String(entry.key));
		expect(keys.filter((key) => key.startsWith("wave:"))).toHaveLength(4);
		expect(keys.filter((key) => key.startsWith("season-level:"))).toHaveLength(
			1
		);
	});
});
