import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	mock,
	test,
} from "bun:test";
import { type Db, MongoClient } from "mongodb";

import type { StoredWallet } from "./bar-store";
import type { ConvertedWallet } from "./shard-conversion";

// The one conversion of the old spell balance (#178) against a real Mongo,
// set by TEST_MONGO_URL (skipped without it; the build pool's --mongo job
// sets it). It works in its own database and drops that database at the
// end. Example data only.

const url = process.env.TEST_MONGO_URL;

// The modules load `@renown/db` and the server env, which want a set-up
// server. Every call here gets this file's own database, so neither loads.
mock.module("@renown/db", () => ({
	client: {
		collection: () => {
			throw new Error("This test passes its own database");
		},
	},
	disconnectDatabase: async () => undefined,
}));
mock.module("@renown/env/server", () => ({ env: {} }));
const { BAR_LEDGER, COSMETIC_WALLETS } = await import("./bar-store");
const { convertSpellShards, SHARD_CONVERSION_KEY } = await import(
	"./shard-conversion"
);

const MERC = "76561198000000001";
const ENTRY = `${MERC}:${SHARD_CONVERSION_KEY}`;
const NOW = new Date("2026-12-18T00:00:00.000Z");
const KNOWN = ["aot-01", "expeditions-01", "missions-01"];

describe.skipIf(!url)("the old spell balance, on a real Mongo", () => {
	const client = new MongoClient(url ?? "mongodb://127.0.0.1:27017");
	const db: Db = client.db(`renown_shard_conversion_${Date.now()}`);
	const wallets = db.collection<ConvertedWallet>(COSMETIC_WALLETS);
	const ledger = db.collection<{ _id: string } & Record<string, unknown>>(
		BAR_LEDGER
	);

	const ask = (serverId: string, shards: number) =>
		convertSpellShards(
			db,
			MERC,
			{ knownServers: KNOWN, serverId, shards },
			NOW
		);
	const sync = (serverId: string, spellShards: number) =>
		db.collection("renown_server_progress").insertOne({
			serverId,
			steamId: MERC,
			syncedAt: NOW,
			xp: { spellShards },
		});
	const wallet = (bars: number): StoredWallet => ({
		_id: MERC,
		bars,
		createdAt: NOW,
		creditCount: 1,
		credited: ["level:5"],
		equipped: {},
		owned: ["hat"],
		updatedAt: NOW,
	});

	beforeAll(async () => {
		await client.connect();
	});
	beforeEach(async () => {
		await db.dropDatabase();
	});
	afterAll(async () => {
		await db.dropDatabase();
		await client.close();
	});

	test("pays every server's balance once, and keeps each one", async () => {
		await wallets.insertOne(wallet(7));
		await sync("expeditions-01", 101);
		await sync("aot-01", 50);
		await sync("retired-01", 9000);

		const first = await ask("missions-01", 203);
		expect(first).toEqual({ bars: 71, fresh: true, shards: 354 });
		const again = { bars: 71, fresh: false, shards: 354 };
		expect(await ask("missions-01", 203)).toEqual(again);
		expect(await ask("expeditions-01", 101)).toEqual(again);
		expect(await ask("aot-01", 60)).toEqual(again);
		const after = await wallets.findOne({ _id: MERC });
		expect(after).toMatchObject({
			bars: 78,
			credited: ["level:5", SHARD_CONVERSION_KEY],
			owned: ["hat"],
		});
		const servers = [
			{ serverId: "missions-01", shards: 203 },
			{ serverId: "aot-01", shards: 50 },
			{ serverId: "expeditions-01", shards: 101 },
		];
		expect(after?.shardConversion?.servers).toEqual(servers);
		expect(await ledger.findOne({ _id: ENTRY })).toMatchObject({
			amount: 71,
			applied: true,
			servers,
			shards: 354,
		});
		// The synced copies are read, never written.
		const rows = await db.collection("renown_server_progress").find().toArray();
		expect(rows.map((row) => row.xp.spellShards)).toEqual([101, 50, 9000]);
	});

	test("pays once when many requests arrive together", async () => {
		await sync("expeditions-01", 100);
		const results = await Promise.all(
			Array.from({ length: 40 }, (_, index) =>
				ask(index % 2 ? "expeditions-01" : "missions-01", index % 2 ? 100 : 25)
			)
		);
		expect(results.filter((result) => result?.fresh)).toHaveLength(1);
		const after = await wallets.findOne({ _id: MERC });
		expect(after?.bars).toBe(after?.shardConversion?.bars as number);
		expect(await ledger.countDocuments()).toBe(1);
		expect(await db.collection("renown_notifications").countDocuments()).toBe(
			1
		);
	});

	test("a retry after a crash before the wallet write pays what was recorded", async () => {
		await wallets.insertOne(wallet(3));
		await ledger.insertOne({
			_id: ENTRY,
			amount: 20,
			applied: false,
			at: NOW,
			key: SHARD_CONVERSION_KEY,
			reason: "Old spell balance of 100 turned into bars",
			servers: [{ serverId: "missions-01", shards: 100 }],
			shards: 100,
			steamId: MERC,
		});
		// The retry reports none, yet the recorded balance is still paid.
		expect(await ask("missions-01", 0)).toMatchObject({
			bars: 20,
			fresh: true,
		});
		expect(await ask("missions-01", 100)).toMatchObject({ fresh: false });
		expect((await wallets.findOne({ _id: MERC }))?.bars).toBe(23);
		expect((await ledger.findOne({ _id: ENTRY }))?.applied).toBe(true);
	});

	test("a retry after a crash past the wallet write pays nothing more", async () => {
		await ask("missions-01", 100);
		await ledger.updateOne({ _id: ENTRY }, { $set: { applied: false } });
		expect(await ask("missions-01", 100)).toEqual({
			bars: 20,
			fresh: false,
			shards: 100,
		});
		expect((await wallets.findOne({ _id: MERC }))?.bars).toBe(20);
	});

	test("no balance writes nothing, and one that shows later is paid", async () => {
		expect(await ask("missions-01", 0)).toBeNull();
		expect(await wallets.countDocuments()).toBe(0);
		expect(await ledger.countDocuments()).toBe(0);
		expect(await ask("expeditions-01", 12)).toEqual({
			bars: 3,
			fresh: true,
			shards: 12,
		});
	});
});
