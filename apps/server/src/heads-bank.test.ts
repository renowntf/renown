import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import {
	database,
	defaultPayload,
	request,
	resetRouteInvariants,
	setSession,
	useRenownRoutes,
} from "./renown-routes-harness";

// Robot heads: banking races and replays straight on the store, and the Head
// count on the run report. Example data only.

useRenownRoutes();

// After the harness has mocked the database and env modules.
const { bankRunHeads, HEAD_BANKS, HEAD_BACKPACKS } = await import(
	"./head-backpack-store"
);

const steamId = defaultPayload.steamId;
const mateId = "76561198000000077";
const RUN = "mvm_rottenburg-1764670000";
const db = {
	collection: (name: string) => database.collection(name),
} as unknown as Db;
const now = new Date("2026-12-02T12:00:00.000Z");

function bank(sack: Record<string, number>, runId = RUN) {
	return bankRunHeads(db, {
		now,
		runId,
		sack,
		serverId: "teufort-01",
		steamId,
	});
}

function storedBackpack() {
	return database.documents(HEAD_BACKPACKS).find((doc) => doc._id === steamId);
}

describe("robot head banking", () => {
	beforeEach(resetRouteInvariants);

	test("two syncs of the same sack at once bank it once", async () => {
		const sack = { "giant-rapid-fire-soldier": 3, soldier: 2 };
		const answers = await Promise.all([bank(sack), bank(sack), bank(sack)]);
		const settled = answers.filter((answer) => answer !== null);
		expect(settled.length).toBeGreaterThan(0);
		for (const answer of settled) {
			expect(answer).toEqual(settled[0]!);
		}
		expect(storedBackpack()?.collected).toBe(5);
		expect(storedBackpack()?.version).toBe(1);
		// One that answered nothing settles on the next sync.
		expect(await bank(sack)).toEqual(settled[0]!);
		expect(storedBackpack()?.collected).toBe(5);
	});

	test("two runs at once both bank, one after the other", async () => {
		const [first, second] = await Promise.all([
			bank({ soldier: 30 }, "run-a"),
			bank({ soldier: 30 }, "run-b"),
		]);
		expect(first?.heads[0]?.count).toBe(30);
		expect(second?.heads[0]?.count).toBe(30);
		const kept = (first?.heads[0]?.kept ?? 0) + (second?.heads[0]?.kept ?? 0);
		// The robot head cap is 40: 20 of the 60 melt.
		expect(kept).toBe(40);
		expect(storedBackpack()?.stacks).toEqual([
			{ count: 40, headId: "soldier" },
		]);
		expect(storedBackpack()?.meltedScrap).toBe(20);
	});

	test("a bank cut off after the backpack was written is finished by the replay", async () => {
		const bankId = `${steamId}:${RUN}`;
		const pending = {
			heads: [{ count: 1, headId: "sentry-buster", kept: 1, melted: 0 }],
			scrap: 0,
		};
		database.seed(HEAD_BACKPACKS, [
			{
				_id: steamId,
				banked: [bankId],
				collected: 1,
				meltedScrap: 0,
				stacks: [{ count: 1, headId: "sentry-buster" }],
				steamId,
				version: 1,
			},
		]);
		database.seed(HEAD_BANKS, [
			{
				_id: bankId,
				applied: false,
				heads: [],
				pending,
				runId: RUN,
				scrap: 0,
				serverId: "teufort-01",
				steamId,
			},
		]);
		expect(await bank({ "sentry-buster": 1 })).toEqual({
			heads: pending.heads,
			runId: RUN,
			scrap: 0,
		});
		expect(storedBackpack()?.collected).toBe(1);
		expect(database.documents(HEAD_BANKS)[0]?.applied).toBe(true);
	});

	test("a Steam id that is not 17 digits banks nothing", async () => {
		const answer = await bankRunHeads(db, {
			now,
			runId: RUN,
			sack: { soldier: 1 },
			serverId: "teufort-01",
			steamId: "STEAM_0:1:12345",
		});
		expect(answer).toBeNull();
		expect(database.documents(HEAD_BACKPACKS)).toHaveLength(0);
	});
});

describe("the Head count on the run report", () => {
	beforeEach(() => {
		resetRouteInvariants();
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "head-merc" },
		]);
		setSession({ user: { id: "head-merc", name: "Example Head Hunter" } });
	});

	function row(id: string, fields: Record<string, unknown> = {}) {
		return {
			classId: "soldier",
			completed: true,
			displayName: `Merc ${id.slice(-2)}`,
			map: "mvm_rottenburg",
			missionId: "mvm-rottenburg-mission-1",
			mode: "rift",
			runId: RUN,
			serverId: "teufort-01",
			stars: 3,
			steamId: id,
			syncedAt: now,
			wave: 8,
			waveStars: [],
			...fields,
		};
	}

	test("lists every merc of the run with the heads they banked", async () => {
		database.seed("renown_run_sessions", [
			row(steamId, {
				heads: [
					{ count: 2, headId: "giant-rapid-fire-soldier", kept: 1, melted: 1 },
				],
			}),
			row(mateId, { classId: "medic" }),
		]);
		const response = await request(`/api/renown/match?runId=${RUN}`);
		expect(response.status).toBe(200);
		const answer = (await response.json()) as {
			debrief?: unknown;
			headCount: { squad: Record<string, unknown>[] } | null;
		};
		expect(answer.debrief).toBeUndefined();
		expect(answer.headCount?.squad).toHaveLength(2);
		const you = answer.headCount?.squad.find((merc) => merc.you === true);
		expect(you).toMatchObject({
			classId: "soldier",
			heads: [
				{ count: 2, headId: "giant-rapid-fire-soldier", kept: 1, melted: 1 },
			],
			playerId: steamId,
		});
		const mate = answer.headCount?.squad.find(
			(merc) => merc.playerId === mateId
		);
		expect(mate).toMatchObject({ classId: "medic", heads: [], you: false });
	});

	test("is null when nobody banked a head", async () => {
		database.seed("renown_run_sessions", [row(steamId), row(mateId)]);
		const response = await request(`/api/renown/match?runId=${RUN}`);
		expect(
			((await response.json()) as { headCount: unknown }).headCount
		).toBeNull();
	});
});
