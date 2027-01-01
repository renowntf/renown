import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type Document, MongoClient } from "mongodb";

import { mapTotalsPipeline, shapeMapTotalsBoard } from "./run-stats";

// The waves the map totals count as cleared: each mode reports its own way.
// The last part runs the totals on a real Mongo, set by TEST_MONGO_URL
// (skipped without it). Example data only.

type Stage = Record<string, unknown>;

function stage(pipeline: Stage[], name: string): Stage[] {
	return pipeline.filter((entry) => name in entry);
}

/** The body of one stage (its `$group`, `$facet` and so on); fails the test when the stage is missing. */
function body(entry: Stage | undefined, name: string): Stage {
	const value = entry?.[name];
	if (typeof value !== "object" || value === null) {
		throw new Error(`no ${name} stage`);
	}
	return value as Stage;
}

/** How the totals work out the waves a run cleared. */
function wavesCleared() {
	const [, fields] = stage(mapTotalsPipeline(null), "$addFields");
	const { wavesCleared: cleared } = body(fields, "$addFields");
	return (
		cleared as {
			$switch: { branches: { case: Stage; then: unknown }[]; default: Stage };
		}
	).$switch;
}

describe("waves cleared", () => {
	test("a lost run cleared the waves before the one it fell on", () => {
		expect(wavesCleared().default).toEqual({
			$cond: [
				{ $eq: ["$cleared", 1] },
				"$wave",
				{ $max: [0, { $subtract: ["$wave", 1] }] },
			],
		});
	});

	test("an endless run cleared every wave it reports", () => {
		expect(wavesCleared().branches[0]).toEqual({
			case: {
				$or: [
					{ $eq: ["$mode", "expedition"] },
					{ $eq: ["$playlistId", "gauntlet"] },
				],
			},
			then: "$wave",
		});
	});

	test("a run has the squad's waves, never fewer than one merc cleared", () => {
		const [group] = stage(mapTotalsPipeline(null), "$group");
		expect(body(group, "$group").wave).toEqual({
			$max: {
				$max: [{ $ifNull: ["$wave", 0] }, { $ifNull: ["$squadRun.waves", 0] }],
			},
		});
	});

	test("a Blitz run cleared the waves its mercs played, each once", () => {
		const pipeline = mapTotalsPipeline(null);
		const [group] = stage(pipeline, "$group");
		expect(body(group, "$group").blitzWaves).toEqual({
			$push: {
				$cond: [
					{ $eq: ["$playlistId", "blitz"] },
					{ $ifNull: ["$wavesCompleted", []] },
					[],
				],
			},
		});
		const [fields] = stage(pipeline, "$addFields");
		expect(body(fields, "$addFields").blitzWaves).toEqual({
			$reduce: {
				in: { $setUnion: ["$$value", "$$this"] },
				initialValue: [],
				input: "$blitzWaves",
			},
		});
		expect(wavesCleared().branches[1]).toEqual({
			case: { $gt: [{ $size: "$blitzWaves" }, 0] },
			then: { $size: "$blitzWaves" },
		});
	});
});

const url = process.env.TEST_MONGO_URL;

const ADA = "76561198000000001";
const BEN = "76561198000000002";
const CAT = "76561198000000003";
const NOW = new Date("2026-12-31T12:00:00.000Z");

/** One merc's session in an Expedition, as their last sync left it. */
function session(
	steamId: string,
	runId: string,
	wave: number,
	squadRun?: { runId: string; waves: number }
): Document {
	return {
		completed: false,
		durationSeconds: wave * 60,
		invalid: false,
		map: "mvm_mannworks",
		missionId: "expedition",
		mode: "expedition",
		playlistId: "expeditions",
		robots: wave * 10,
		runId,
		serverId: "teufort-01",
		...(squadRun ? { squadRun } : {}),
		steamId,
		syncedAt: NOW,
		wave,
	};
}

// Ada plays waves 1 to 10 and leaves; Ben comes in wave 6 and stays to the
// end, wave 12. Nobody has all twelve.
const SQUAD = "mvm_mannworks-1000";
const FIRST = [
	session(ADA, "mvm_mannworks-s1003", 10, { runId: SQUAD, waves: 10 }),
	session(BEN, "mvm_mannworks-s1400", 6, { runId: SQUAD, waves: 12 }),
];

describe.skipIf(!url)("the totals of sessions on Mongo", () => {
	const client = new MongoClient(url ?? "mongodb://127.0.0.1:27017");
	const db = client.db(`renown_run_stats_${Date.now()}`);
	const sessions = db.collection("renown_run_sessions");

	beforeAll(async () => {
		await client.connect();
	});

	afterAll(async () => {
		await db.dropDatabase();
		await client.close();
	});

	async function totals(rows: readonly Document[]) {
		await sessions.deleteMany({});
		await sessions.insertMany(rows.map((row) => ({ ...row })));
		const [facet] = await sessions.aggregate(mapTotalsPipeline(null)).toArray();
		return shapeMapTotalsBoard(facet, NOW).total;
	}

	test("two mercs a few seconds apart are one run, each wave once", async () => {
		const squadRun = { runId: SQUAD, waves: 5 };
		expect(
			await totals([
				session(ADA, "mvm_mannworks-s1003", 5, squadRun),
				session(BEN, "mvm_mannworks-s1007", 5, squadRun),
			])
		).toMatchObject({ runs: 1, uniqueMercs: 2, wavesCleared: 5 });
	});

	test("a late joiner and an early leaver share the squad's waves", async () => {
		expect(await totals(FIRST)).toMatchObject({ runs: 1, wavesCleared: 12 });
	});

	test("two squads one after the other are two runs", async () => {
		const next = { runId: "mvm_mannworks-3000", waves: 4 };
		expect(
			await totals([
				...FIRST,
				session(ADA, "mvm_mannworks-s3002", 4, next),
				session(CAT, "mvm_mannworks-s3005", 4, next),
			])
		).toMatchObject({ runs: 2, uniqueMercs: 3, wavesCleared: 16 });
	});

	test("the same run id on two servers is two runs", async () => {
		const [ada, ben] = FIRST;
		expect(
			await totals([{ ...ada }, { ...ben, serverId: "teufort-02" }])
		).toMatchObject({ runs: 2, wavesCleared: 22 });
	});

	test("rows without the squad's run count by their own, as before", async () => {
		const mission = {
			mode: "rift",
			playlistId: "missions",
			runId: "mvm_mannworks-5000",
		};
		expect(
			await totals([
				session(ADA, "mvm_mannworks-s1003", 10),
				session(BEN, "mvm_mannworks-s1400", 6),
				// A mission lost on wave 4: its mercs share the run's id.
				{ ...session(ADA, "", 4), ...mission },
				{ ...session(CAT, "", 4), ...mission },
			])
		).toMatchObject({ runs: 3, uniqueMercs: 3, wavesCleared: 19 });
	});

	test("mercs, hours and robots do not change with the fold", async () => {
		const same = { mercSeconds: 960, robotsDestroyed: 160, uniqueMercs: 2 };
		expect(await totals(FIRST)).toMatchObject({ ...same, runs: 1 });
		expect(
			await totals(FIRST.map(({ squadRun: _squadRun, ...row }) => row))
		).toMatchObject({ ...same, runs: 2, wavesCleared: 16 });
	});
});
