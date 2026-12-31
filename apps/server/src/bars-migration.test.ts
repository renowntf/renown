import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type Db, type Document, MongoClient } from "mongodb";

import { migrateToBars } from "./bars-migration";
import type { StoredDoc } from "./bars-migration-fields";

// The bars migration against a real Mongo, set by TEST_MONGO_URL (skipped
// without it). It seeds documents in the old shapes, checks a dry run writes
// nothing, a run keeps every wallet total, and a second run changes nothing.
// Each run uses its own database, dropped at the end. Example data only.

const url = process.env.TEST_MONGO_URL;

const A = "76561198000000001";
const B = "76561198000000002";
const C = "76561198000000003";
const at = new Date("2026-12-10T12:00:00.000Z");

function docs(db: Db, name: string) {
	return db.collection<StoredDoc>(name);
}

/** The same database, where C is paid a bar right after each wallet sum, as
 * by another API process that serves while this one starts. */
function paidMeanwhile(db: Db): Db {
	const wallets = docs(db, "renown_cosmetics");
	const aggregate = (pipeline: Document[]) => ({
		toArray: async () => {
			const rows = await wallets.aggregate(pipeline).toArray();
			await wallets.updateOne({ _id: C }, { $inc: { bars: 1 } });
			return rows;
		},
	});
	const paid = new Proxy(wallets, {
		get: (target, key) => {
			if (key === "aggregate") {
				return aggregate;
			}
			const value: unknown = Reflect.get(target, key, target);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
	return new Proxy(db, {
		get: (target, key) => {
			if (key === "collection") {
				return (name: string) =>
					name === "renown_cosmetics" ? paid : target.collection(name);
			}
			const value: unknown = Reflect.get(target, key, target);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
}

async function seed(db: Db): Promise<void> {
	await docs(db, "renown_cosmetics").insertMany([
		{ _id: A, metalScrap: 27, owned: [] },
		{ _id: B, bars: 5, metalScrap: 4, owned: [] },
		{ _id: C, bars: 10, owned: [] },
	]);
	await docs(db, "renown_metal_ledger").insertMany([
		{ _id: `${A}:wave:1`, amount: 27, applied: true, at, key: "wave:1" },
		{ _id: `${B}:wave:2`, amount: 4, applied: true, at, key: "wave:2" },
	]);
	await docs(db, "renown_bar_ledger").insertOne({
		_id: `${B}:wave:2`,
		amount: 4,
		applied: true,
		at,
		key: "wave:2",
	});
	await docs(db, "renown_reward_grants").insertMany([
		{ _id: `${A}:cake`, kind: "metal", label: "Cake", refined: 2, steamId: A },
		{ _id: `${A}:punch`, kind: "metal", refined: 0, scrap: 1, steamId: A },
		{ _id: `${B}:title`, itemId: "title", kind: "title", refined: 0 },
	]);
	await docs(db, "renown_season_pass_claims").insertOne({
		_id: `${A}:pass-1`,
		amount: 27,
		kind: "metal",
		label: "Old label",
	});
	await docs(db, "renown_contract_payouts").insertOne({
		_id: `${A}:order:day-1`,
		metalScrap: 9,
		source: "rotation",
	});
	await docs(db, "renown_head_backpacks").insertOne({
		_id: A,
		meltedScrap: 6,
	});
	await docs(db, "renown_head_banks").insertOne({
		_id: `${A}:run`,
		pending: { heads: [], scrap: 3 },
		scrap: 3,
	});
	await docs(db, "renown_game_config").insertOne({
		_id: "current",
		tunables: {
			dailyDuty: { punchScrap: 2, punchXp: 40 },
			levels: { starScrap: 4, weaponTopScrap: 9 },
			streakRewards: { reclaimedDay: 3, refinedDay: 21 },
		},
		tunablesHistory: [
			{ at: at.toISOString(), key: "levels.starScrap", new: 4, old: 3 },
			{ at: at.toISOString(), key: "dailyDuty.punchXp", new: 40, old: 30 },
		],
	});
}

describe.skipIf(!url)("the Australium bars migration on Mongo", () => {
	const client = new MongoClient(url ?? "mongodb://127.0.0.1:27017");
	const db = client.db(`renown_bars_migration_${Date.now()}`);

	beforeAll(async () => {
		await client.connect();
		await seed(db);
	});

	afterAll(async () => {
		await db.dropDatabase();
		await client.close();
	});

	test("a dry run counts and writes nothing", async () => {
		const result = await migrateToBars(db, { dryRun: true });
		expect(result.walletTotals).toEqual({ after: 46, before: 46 });
		expect(result.wallets).toEqual({ changed: 0, found: 2 });
		expect(result.ledger).toEqual({ changed: 0, dropped: false, found: 1 });
		expect(result.rewardGrants).toEqual({ changed: 0, found: 3 });
		expect(result.tunables).toEqual({ changed: 0, found: 5 });
		const wallet = await docs(db, "renown_cosmetics").findOne({ _id: A });
		expect(wallet?.metalScrap).toBe(27);
		expect(await docs(db, "renown_metal_ledger").countDocuments()).toBe(2);
	});

	test("a run moves every field and keeps the wallet totals", async () => {
		const result = await migrateToBars(db, { dryRun: false });
		expect(result.walletTotals).toEqual({ after: 46, before: 46 });
		expect(result.wallets).toEqual({ changed: 2, found: 2 });
		expect(result.ledger).toEqual({ changed: 1, dropped: true, found: 1 });

		const wallets = await docs(db, "renown_cosmetics")
			.find({}, { sort: { _id: 1 } })
			.toArray();
		expect(wallets.map((wallet) => wallet.bars)).toEqual([27, 9, 10]);
		expect(wallets.some((wallet) => "metalScrap" in wallet)).toBe(false);

		const collections = await db.listCollections().toArray();
		expect(collections.map((entry) => entry.name)).not.toContain(
			"renown_metal_ledger"
		);
		expect(await docs(db, "renown_bar_ledger").countDocuments()).toBe(2);

		const grants = docs(db, "renown_reward_grants");
		expect(await grants.findOne({ _id: `${A}:cake` })).toEqual({
			_id: `${A}:cake`,
			bars: 18,
			itemId: "australium-bars",
			kind: "bars",
			label: "18 Australium bars",
			steamId: A,
		});
		const punch = await grants.findOne({ _id: `${A}:punch` });
		expect(punch?.bars).toBe(1);
		expect(punch?.label).toBe("1 Australium bar");
		expect(await grants.findOne({ _id: `${B}:title` })).toEqual({
			_id: `${B}:title`,
			bars: 0,
			itemId: "title",
			kind: "title",
		});

		const claim = await docs(db, "renown_season_pass_claims").findOne({});
		expect(claim).toMatchObject({ amount: 27, kind: "bars" });
		expect(claim?.label).toBe("27 Australium bars");
		const payout = await docs(db, "renown_contract_payouts").findOne({});
		expect(payout).toEqual({
			_id: `${A}:order:day-1`,
			bars: 9,
			source: "rotation",
		});
		const backpack = await docs(db, "renown_head_backpacks").findOne({});
		expect(backpack).toEqual({ _id: A, meltedBars: 6 });
		const bank = await docs(db, "renown_head_banks").findOne({});
		expect(bank).toEqual({
			_id: `${A}:run`,
			bars: 3,
			pending: { bars: 3, heads: [] },
		});

		const config = await docs(db, "renown_game_config").findOne({});
		expect(config?.tunables).toEqual({
			dailyDuty: { punchBars: 2, punchXp: 40 },
			levels: { starBars: 4, weaponTopBars: 9 },
			streakRewards: { barsDay: 3, bigBarsDay: 21 },
		});
		const history = config?.tunablesHistory as { key: string }[];
		expect(history.map((entry) => entry.key)).toEqual([
			"levels.starBars",
			"dailyDuty.punchXp",
		]);
	});

	test("a second run finds nothing and keeps the totals", async () => {
		const result = await migrateToBars(db, { dryRun: false });
		expect(result.walletTotals).toEqual({ after: 46, before: 46 });
		for (const count of [
			result.wallets,
			result.ledger,
			result.rewardGrants,
			result.seasonPassClaims,
			result.contractPayouts,
			result.headBackpacks,
			result.headBanks,
			result.tunables,
			result.tunablesHistory,
		]) {
			expect(count).toMatchObject({ changed: 0, found: 0 });
		}
	});

	test("a wallet an old build credits after a run moves on the next", async () => {
		await docs(db, "renown_cosmetics").updateOne(
			{ _id: C },
			{ $inc: { metalScrap: 3 } }
		);
		const result = await migrateToBars(db, { dryRun: false });
		expect(result.walletTotals).toEqual({ after: 49, before: 49 });
		const wallet = await docs(db, "renown_cosmetics").findOne({ _id: C });
		expect(wallet).toMatchObject({ bars: 13 });
		expect(wallet && "metalScrap" in wallet).toBe(false);
	});

	test("bars paid by another process while it runs do not hold the wallets", async () => {
		const { walletTotals } = await migrateToBars(paidMeanwhile(db), {
			dryRun: false,
		});
		expect(walletTotals.after).toBe(walletTotals.before);
		const wallet = await docs(db, "renown_cosmetics").findOne({ _id: C });
		expect(wallet?.bars).toBeGreaterThan(13);
	});

	test("a run that moves a wallet still compares the totals", async () => {
		await docs(db, "renown_cosmetics").updateOne(
			{ _id: C },
			{ $inc: { metalScrap: 3 } }
		);
		const { walletTotals } = await migrateToBars(paidMeanwhile(db), {
			dryRun: false,
		});
		expect(walletTotals.after).not.toBe(walletTotals.before);
	});
});
