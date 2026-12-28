import { describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import { useCosmeticsRoutes } from "./cosmetics-routes-harness";
import { createFakeMongoClient } from "./test-helpers/fake-mongo";

// The bars of four Australium purchases, given back once (#350). Example
// data only: the mercs are made up.

useCosmeticsRoutes();

// After the harness: this loads the database module, which reads the env the
// harness mocks.
const { PAYBACK_BARS, PAYBACK_ITEMS, PAYBACK_UNTIL, payBackAustraliums } =
	await import("./australium-payback");

const ONE = "76561198000000001";
const TWO = "76561198000000002";
const BOUGHT = new Date("2026-12-27T12:00:00Z");
const NOW = new Date("2026-12-29T12:00:00Z");
const [GRENADE, MINIGUN, STICKY, WRENCH] = PAYBACK_ITEMS;

function setUp() {
	const database = createFakeMongoClient();
	const db = database as unknown as Db;
	return {
		bars: (steamId: string) =>
			database
				.documents("renown_cosmetics")
				.find((doc) => doc._id === steamId)?.bars,
		buy: (steamId: string, item: string, extra: Record<string, unknown> = {}) =>
			database.collection("renown_bar_ledger").insertOne({
				_id: `${steamId}:buy:${item}`,
				amount: -PAYBACK_BARS,
				applied: true,
				at: BOUGHT,
				key: `buy:${item}`,
				reason: `Bought ${item}`,
				steamId,
				...extra,
			}),
		merc: (steamId: string, bars: number, owned: string[]) =>
			database.collection("renown_cosmetics").insertOne({
				_id: steamId,
				bars,
				createdAt: BOUGHT,
				creditCount: 0,
				credited: [],
				equipped: {},
				owned,
				updatedAt: BOUGHT,
			}),
		owned: (steamId: string) =>
			database
				.documents("renown_cosmetics")
				.find((doc) => doc._id === steamId)?.owned,
		refunds: () =>
			database
				.documents("renown_bar_ledger")
				.filter((doc) => String(doc.key).startsWith("refund:")),
		run: () => payBackAustraliums(db, NOW),
	};
}

async function counted() {
	const store = setUp();
	await store.merc(ONE, 10, [GRENADE, MINIGUN, STICKY]);
	await store.merc(TWO, 0, [WRENCH, "australium-smg"]);
	await store.buy(ONE, GRENADE);
	await store.buy(ONE, MINIGUN);
	await store.buy(ONE, STICKY);
	await store.buy(TWO, WRENCH);
	await store.buy(TWO, "australium-smg");
	return store;
}

describe("the Australium payback", () => {
	test("pays each purchase back once, however often it runs", async () => {
		const store = await counted();
		expect(await store.run()).toEqual({
			balances: { after: 550, before: 10 },
			found: 4,
			paid: 4,
			refused: false,
		});
		expect(store.bars(ONE)).toBe(415);
		expect(store.bars(TWO)).toBe(135);
		expect(await store.run()).toEqual({
			balances: { after: 550, before: 550 },
			found: 4,
			paid: 0,
			refused: false,
		});
		expect(store.refunds()).toHaveLength(4);
	});

	test("the mercs keep their weapons, and the SMG is not paid back", async () => {
		const store = await counted();
		await store.run();
		expect(store.owned(ONE)).toEqual([GRENADE, MINIGUN, STICKY]);
		expect(store.owned(TWO)).toEqual([WRENCH, "australium-smg"]);
		expect(store.refunds().map((doc) => doc.key)).not.toContain(
			"refund:buy:australium-smg"
		);
	});

	test("a later purchase and one that never paid get nothing", async () => {
		const store = setUp();
		await store.merc(ONE, 0, [WRENCH]);
		await store.buy(ONE, WRENCH, {
			at: new Date(PAYBACK_UNTIL.getTime() + 1000),
		});
		await store.buy(TWO, WRENCH, { applied: false });
		expect(await store.run()).toMatchObject({ found: 0, paid: 0 });
		expect(store.bars(ONE)).toBe(0);
		expect(store.refunds()).toHaveLength(0);
	});

	test("a run that stopped half way is finished, not paid twice", async () => {
		const store = await counted();
		await store.buy(TWO, "payback", {
			_id: `${TWO}:refund:buy:${WRENCH}`,
			amount: PAYBACK_BARS,
			applied: false,
			key: `refund:buy:${WRENCH}`,
			owed: true,
		});
		expect(await store.run()).toMatchObject({ paid: 4 });
		expect(store.bars(TWO)).toBe(135);
		expect(store.refunds()).toHaveLength(4);
	});

	test("pays nobody when it finds more than was counted, or another price", async () => {
		const more = await counted();
		await more.buy(TWO, GRENADE);
		expect(await more.run()).toMatchObject({ paid: 0, refused: true });
		expect(more.refunds()).toHaveLength(0);

		const price = setUp();
		await price.merc(ONE, 0, [WRENCH]);
		await price.buy(ONE, WRENCH, { amount: -100 });
		expect(await price.run()).toMatchObject({ paid: 0, refused: true });
		expect(price.bars(ONE)).toBe(0);
	});
});
