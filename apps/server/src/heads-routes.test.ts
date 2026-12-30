import { beforeEach, describe, expect, test } from "bun:test";
import { parseHeadBackpack } from "@renown/game-data";

import type { HeadSackReport } from "./head-sack";
import {
	database,
	defaultPayload,
	downCollections,
	makePayload,
	postJson,
	request,
	resetRouteInvariants,
	setSession,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";

// Robot heads on the API: a sync's sack banked once per merc and run, the
// melted bars paid once, and GET /api/renown/heads. Example data only: the
// merc, runs and sacks are made up.

useRenownRoutes();

const steamId = defaultPayload.steamId;
const RUN = "mvm_rottenburg-1764670000";
const auth = { authorization: `Bearer ${syncToken}` };
let sequence = 0;

function sack(entries: HeadSackReport["sack"], runId = RUN): HeadSackReport {
	return { runId, sack: entries };
}

/** A sync of the run's end with this sack; every call is the next sequence. */
async function syncHeads(heads: unknown, runId = RUN) {
	sequence += 1;
	const body = {
		...makePayload({ sequence }),
		heads,
		run: { ...makePayload().run!, runId },
	};
	return await postJson("/api/renown/server-sync", body, auth);
}

async function readBackpack() {
	setSession({ user: { id: "head-merc", name: "Example Head Hunter" } });
	const response = await request("/api/renown/heads");
	expect(response.status).toBe(200);
	return parseHeadBackpack(await response.json());
}

const FIRST_SACK = sack([
	{ count: 2, robot: "giant-rapid-fire-soldier", size: "giant" },
	{ count: 3, robot: "soldier", size: "robot" },
	// An unnamed giant Soldier: the robot log calls it "soldier", the Book
	// "giant-soldier".
	{ count: 1, robot: "soldier", size: "giant" },
]);

describe("robot heads", () => {
	beforeEach(() => {
		resetRouteInvariants();
		sequence = 0;
		database.seed("account", [
			{ accountId: steamId, providerId: "steam", userId: "head-merc" },
		]);
	});

	test("banks a run's sack into the backpack under Book ids", async () => {
		const response = await syncHeads(FIRST_SACK);
		expect(response.status).toBe(202);
		const answer = (await response.json()) as { heads: unknown };
		expect(answer.heads).toEqual({
			bars: 0,
			heads: expect.arrayContaining([
				{ count: 2, headId: "giant-rapid-fire-soldier", kept: 2, melted: 0 },
				{ count: 1, headId: "giant-soldier", kept: 1, melted: 0 },
				{ count: 3, headId: "soldier", kept: 3, melted: 0 },
			]),
			runId: RUN,
		});
		const backpack = await readBackpack();
		expect(backpack?.collected).toBe(6);
		expect(backpack?.meltedBars).toBe(0);
		expect(backpack?.stacks).toEqual(
			expect.arrayContaining([
				{ count: 2, headId: "giant-rapid-fire-soldier" },
				{ count: 1, headId: "giant-soldier" },
				{ count: 3, headId: "soldier" },
			])
		);
	});

	test("a sack sent again for the same run banks once", async () => {
		const first = (await (await syncHeads(FIRST_SACK)).json()) as {
			heads: unknown;
		};
		const again = await syncHeads(FIRST_SACK);
		expect(again.status).toBe(202);
		expect(((await again.json()) as { heads: unknown }).heads).toEqual(
			first.heads
		);
		const backpack = await readBackpack();
		expect(backpack?.collected).toBe(6);
		expect(
			backpack?.stacks.find((stack) => stack.headId === "soldier")?.count
		).toBe(3);
		expect(database.documents("renown_head_banks")).toHaveLength(1);

		// Another run is its own bank.
		await syncHeads(
			sack(
				[{ count: 1, robot: "soldier", size: "robot" }],
				"mvm_rottenburg-1764679999"
			),
			"mvm_rottenburg-1764679999"
		);
		const after = await readBackpack();
		expect(after?.collected).toBe(7);
		expect(
			after?.stacks.find((stack) => stack.headId === "soldier")?.count
		).toBe(4);
	});

	test("heads past the cap melt down into bars, paid once", async () => {
		database.seed("renown_head_backpacks", [
			{
				_id: steamId,
				banked: [],
				collected: 15,
				meltedBars: 0,
				stacks: [{ count: 15, headId: "giant-rapid-fire-soldier" }],
				steamId,
				version: 1,
			},
		]);
		const response = await syncHeads(
			sack([{ count: 2, robot: "giant-rapid-fire-soldier", size: "giant" }])
		);
		expect(((await response.json()) as { heads: unknown }).heads).toEqual({
			bars: 6,
			heads: [
				{ count: 2, headId: "giant-rapid-fire-soldier", kept: 0, melted: 2 },
			],
			runId: RUN,
		});
		await syncHeads(
			sack([{ count: 2, robot: "giant-rapid-fire-soldier", size: "giant" }])
		);
		const wallet = database
			.documents("renown_cosmetics")
			.find((doc) => doc._id === steamId);
		const ledger = database
			.documents("renown_bar_ledger")
			.filter((entry) => entry.steamId === steamId);
		// The run's play pays its own bars too (cleared waves, season levels):
		// the wallet is every entry, the melt-down one of them, once.
		expect(wallet?.bars).toBe(
			ledger.reduce(
				(sum, entry) => sum + (entry.applied ? Number(entry.amount) : 0),
				0
			)
		);
		const melted = ledger.filter((entry) => entry.key === `heads:${RUN}`);
		expect(melted).toHaveLength(1);
		expect(melted[0]).toMatchObject({
			amount: 6,
			applied: true,
			key: `heads:${RUN}`,
			reason: "Robot heads melted down past the backpack's cap",
		});
		const backpack = await readBackpack();
		expect(backpack?.meltedBars).toBe(6);
		expect(backpack?.collected).toBe(17);
		expect(backpack?.stacks).toEqual([
			{ count: 15, headId: "giant-rapid-fire-soldier" },
		]);
	});

	test("keeps what the sack came to on the merc's row of the run", async () => {
		await syncHeads(FIRST_SACK);
		const row = database
			.documents("renown_run_sessions")
			.find((doc) => doc.runId === RUN && doc.steamId === steamId);
		expect(row?.heads).toEqual(
			expect.arrayContaining([
				{ count: 2, headId: "giant-rapid-fire-soldier", kept: 2, melted: 0 },
			])
		);
	});

	test("a Workshop robot gets a head under its robot log id and size", async () => {
		await syncHeads(
			sack([{ count: 1, robot: "crusher-of-teufort", size: "giant" }])
		);
		const backpack = await readBackpack();
		// The size rides in the id, so the head keeps a giant's cap.
		expect(backpack?.stacks).toEqual([
			{ count: 1, headId: "crusher-of-teufort:giant" },
		]);
	});

	test("the Heavy's heads under the old id are one stack with the new", async () => {
		database.seed("renown_head_backpacks", [
			{
				_id: steamId,
				banked: [],
				collected: 55,
				meltedBars: 0,
				stacks: [
					{ count: 30, headId: "heavyweapons:robot" },
					{ count: 25, headId: "heavy" },
				],
				steamId,
				version: 1,
			},
		]);
		// Read before anything is written: past the cap, and all there.
		expect((await readBackpack())?.stacks).toEqual([
			{ count: 55, headId: "heavy" },
		]);
		// A game server with the old plugin still sends the old name.
		const response = await syncHeads(
			sack([{ count: 1, robot: "heavyweapons", size: "robot" }])
		);
		expect(((await response.json()) as { heads: unknown }).heads).toEqual({
			bars: 1,
			heads: [{ count: 1, headId: "heavy", kept: 0, melted: 1 }],
			runId: RUN,
		});
		// The write keeps one stack under the new id, with no head lost.
		expect(database.documents("renown_head_backpacks")[0]?.stacks).toEqual([
			{ count: 55, headId: "heavy" },
		]);
	});

	test("refuses a sack that breaks the rules", async () => {
		const tooMany = Array.from({ length: 65 }, (_, index) => ({
			count: 1,
			robot: `robot-${index}`,
			size: "robot",
		}));
		for (const heads of [
			sack([{ count: 0, robot: "soldier", size: "robot" }]),
			{ runId: RUN, sack: [{ count: 1, robot: "tank", size: "tank" }] },
			{ runId: RUN, sack: [{ count: 1, robot: "Soldier!", size: "robot" }] },
			{ runId: RUN, sack: tooMany },
			{ runId: "Not a run", sack: [] },
		]) {
			const response = await syncHeads(heads);
			expect(response.status).toBe(400);
		}
		expect(database.documents("renown_head_backpacks")).toHaveLength(0);
	});

	test("a backpack that cannot be written costs the bank, not the sync", async () => {
		downCollections.add("renown_head_backpacks");
		const down = await syncHeads(FIRST_SACK);
		expect(down.status).toBe(202);
		expect(((await down.json()) as { heads: unknown }).heads).toBeNull();
		downCollections.clear();
		const again = await syncHeads(FIRST_SACK);
		expect(
			((await again.json()) as { heads: { runId: string } }).heads.runId
		).toBe(RUN);
		expect((await readBackpack())?.collected).toBe(6);
	});

	test("answers the signed-in merc's backpack, and nobody else's", async () => {
		setSession(null);
		expect((await request("/api/renown/heads")).status).toBe(401);
		setSession({ user: { id: "no-steam", name: "Example Email Merc" } });
		expect((await request("/api/renown/heads")).status).toBe(409);
		const empty = await readBackpack();
		expect(empty).toEqual({ collected: 0, meltedBars: 0, stacks: [] });
		const response = await request("/api/renown/heads");
		expect(response.headers.get("cache-control")).toContain("no-store");
	});
});
