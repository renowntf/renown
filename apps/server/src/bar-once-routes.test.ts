import { describe, expect, test } from "bun:test";
import {
	BAR_EARNINGS,
	COSMETIC_CATALOG,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	clock,
	database,
	json,
	merc,
	seedWallet,
	signIn,
	siteWrite,
	useCosmeticsRoutes,
} from "./cosmetics-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";

// Every change to a bar wallet counts once (#264): sent twice, in parallel,
// and sent again after a crash between two of its writes. Example data only.

useCosmeticsRoutes();

// After the harness: these load the database module, which reads the env
// the harness mocks.
const { creditBars, creditRewardGrantBars } = await import("./bar-store");
const { spendBarsOnItem } = await import("./bar-spend");
const { spendBarsOnSpell } = await import("./spell-bars");
const { creditSyncBars } = await import("./cosmetics-bars");

const WALLETS = "renown_cosmetics";
const LEDGER = "renown_bar_ledger";
const SERVER = "teufort-01";
const db = database as unknown as Db;
const { steamId } = merc;
const now = () => new Date(clock);

/** The database of one request, interrupted before its nth write there. */
const before = (name: string, nth: number, action: () => unknown = crash) =>
	interruptedDb(database, name, nth, action);

interface WalletDoc {
	bars: number;
	credited: string[];
	extractionMarks?: Record<string, number>;
}

function walletDoc(): WalletDoc | undefined {
	return database.documents(WALLETS).find((doc) => doc._id === steamId) as
		| WalletDoc
		| undefined;
}

const entries = (key: string) =>
	database.documents(LEDGER).filter((entry) => entry.key === key);

const credit = (on: Db, key: string, bars = 2) =>
	creditBars(on, steamId, bars, "Example credit", key, now());

/** Enough other credits for the wallet to drop its oldest keys. */
async function creditMany(): Promise<void> {
	for (let nr = 0; nr < 300; nr++) {
		await credit(db, `example:${nr}`, 1);
	}
}

describe("a bar credit", () => {
	test("sent in parallel and again adds once", async () => {
		const sent = await Promise.all([
			credit(db, "wave:1"),
			credit(db, "wave:1"),
			credit(db, "wave:1"),
		]);
		expect(sent.filter(Boolean)).toHaveLength(1);
		expect(await credit(db, "wave:1")).toBe(false);
		expect(walletDoc()?.bars).toBe(2);
		expect(entries("wave:1")).toEqual([
			expect.objectContaining({ amount: 2, applied: true }),
		]);
	});

	test("adds once after a crash at any of its writes", async () => {
		const crashes: [string, number][] = [
			[LEDGER, 1],
			[WALLETS, 1],
			[WALLETS, 2],
			[LEDGER, 2],
		];
		for (const [index, [name, nth]] of crashes.entries()) {
			const key = `wave:${index}`;
			await expect(credit(before(name, nth), key)).rejects.toThrow(
				"Example crash"
			);
			await Promise.all([credit(db, key), credit(db, key)]);
			expect(walletDoc()?.bars).toBe(2 * (index + 1));
			expect(entries(key)).toEqual([
				expect.objectContaining({ applied: true }),
			]);
		}
	});

	test("that nobody sends again is paid by the next read", async () => {
		await expect(credit(before(WALLETS, 2), "wave:1")).rejects.toThrow();
		expect(walletDoc()?.bars).toBe(0);
		const reads = await Promise.all([
			creditRewardGrantBars(db, steamId, now()),
			creditRewardGrantBars(db, steamId, now()),
		]);
		expect(reads.sort()).toEqual([0, 2]);
		expect(await creditRewardGrantBars(db, steamId, now())).toBe(0);
		expect(walletDoc()?.bars).toBe(2);
	});

	test("replayed late, after its key left the wallet, adds nothing", async () => {
		// In the wallet, but the crash came before its entry was marked.
		await expect(credit(before(LEDGER, 2), "wave:1")).rejects.toThrow();
		await creditMany();
		expect(walletDoc()?.credited).not.toContain("wave:1");
		expect(entries("wave:1")[0]?.applied).toBe(true);
		expect(await credit(db, "wave:1")).toBe(false);
		expect(walletDoc()?.bars).toBe(302);
	});

	test("replayed while its key leaves the wallet adds nothing", async () => {
		await expect(credit(before(LEDGER, 2), "wave:1")).rejects.toThrow();
		// The replay found the entry open; the trim runs before it adds.
		const replay = credit(before(WALLETS, 2, creditMany), "wave:1");
		expect(await replay).toBe(false);
		expect(walletDoc()?.credited).not.toContain("wave:1");
		expect(walletDoc()?.bars).toBe(302);
	});

	test("open from before this rule is marked, or left to its source", async () => {
		await seedWallet(steamId, [], {
			bars: 5,
			creditCount: 1,
			credited: ["wave:1"],
		});
		database.seed(
			LEDGER,
			["wave:1", "wave:2"].map((key) => ({
				_id: `${steamId}:${key}`,
				amount: 5,
				applied: false,
				at: now(),
				key,
				reason: "Example credit",
				steamId,
			}))
		);
		expect(await creditRewardGrantBars(db, steamId, now())).toBe(0);
		expect(entries("wave:1")[0]?.applied).toBe(true);
		expect(entries("wave:2")[0]?.applied).toBe(false);
		expect(await credit(db, "wave:1", 5)).toBe(false);
		expect(await credit(db, "wave:2", 5)).toBe(true);
		expect(walletDoc()?.bars).toBe(10);
	});
});

const spell = SPELL_SHOP_ITEMS.find((item) => item.spellId);
if (!spell) {
	throw new Error("No spell for sale");
}

/** Each way to buy: true when this call paid. */
const spends = [
	{
		buy: async (on: Db) =>
			(await spendBarsOnItem(
				on,
				steamId,
				{ bars: 8, id: "example-item", name: "Example Item" },
				now()
			)) === null,
		key: "buy:example-item",
		name: "a Mann Co. item",
		price: 8,
	},
	{
		buy: async (on: Db) => {
			const spent = await spendBarsOnSpell(on, steamId, spell, "spell", now());
			return spent.refused === null && spent.charged;
		},
		key: `buy:spell:${spell.id}`,
		name: "a spell",
		price: spell.costBars,
	},
];

for (const { buy, key, name, price } of spends) {
	describe(`buying ${name}`, () => {
		const paid = () => {
			expect(walletDoc()?.bars).toBe(1000 - price);
			expect(entries(key)).toEqual([
				expect.objectContaining({ amount: -price, applied: true }),
			]);
		};

		test("in parallel and again pays once", async () => {
			await seedWallet(steamId, [], { bars: 1000 });
			const bought = await Promise.all([buy(db), buy(db), buy(db)]);
			expect(bought.filter(Boolean)).toHaveLength(1);
			expect(await buy(db)).toBe(false);
			paid();
		});

		test("a crash before the wallet pays takes nothing, and a retry pays once", async () => {
			await seedWallet(steamId, [], { bars: 1000 });
			await expect(buy(before(WALLETS, 2))).rejects.toThrow("Example crash");
			expect(walletDoc()?.bars).toBe(1000);
			// A read does not take the bars for an item the merc did not get.
			await creditRewardGrantBars(db, steamId, now());
			expect(walletDoc()?.bars).toBe(1000);
			expect(entries(key)[0]?.applied).toBe(false);
			const bought = await Promise.all([buy(db), buy(db)]);
			expect(bought.filter(Boolean)).toHaveLength(1);
			paid();
		});

		test("a crash after the wallet paid keeps its entry, and a retry pays nothing", async () => {
			await seedWallet(steamId, [], { bars: 1000 });
			await expect(buy(before(LEDGER, 2))).rejects.toThrow("Example crash");
			expect(walletDoc()?.bars).toBe(1000 - price);
			expect(entries(key)[0]).toMatchObject({ amount: -price, applied: false });
			expect(await Promise.all([buy(db), buy(db)])).toEqual([false, false]);
			paid();
		});

		test("the next read marks a spend nobody sends again", async () => {
			await seedWallet(steamId, [], { bars: 1000 });
			await expect(buy(before(LEDGER, 2))).rejects.toThrow("Example crash");
			expect(await creditRewardGrantBars(db, steamId, now())).toBe(0);
			paid();
		});

		test("without the bars writes no entry", async () => {
			await seedWallet(steamId, [], { bars: price - 1 });
			expect(await buy(db)).toBe(false);
			expect(walletDoc()?.bars).toBe(price - 1);
			expect(entries(key)).toHaveLength(0);
		});
	});
}

test("the same buy from the site twice at once is paid once", async () => {
	const item = COSMETIC_CATALOG.find(
		(entry) =>
			entry.source.kind === "bars" && !(entry.consumable || entry.requires)
	);
	const price = item?.source.kind === "bars" ? item.source.bars : 0;
	expect(price).toBeGreaterThan(0);
	await seedWallet(steamId, [], { bars: 9000 });
	signIn(merc);
	const buy = () =>
		json("/api/renown/cosmetics/buy", siteWrite("POST", { itemId: item?.id }));
	const answers = await Promise.all([buy(), buy()]);
	expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
	expect((await buy()).status).toBe(409);
	expect(walletDoc()?.bars).toBe(9000 - price);
	expect(entries(`buy:${item?.id}`)).toEqual([
		expect.objectContaining({ amount: -price, applied: true }),
	]);
});

describe("extraction hauls", () => {
	const haul = BAR_EARNINGS.extraction;
	const mark = () => walletDoc()?.extractionMarks?.[SERVER];
	/** A sync whose merc has banked `extractions` hauls on the server. */
	const sync = (extractions: number, on = db) =>
		creditSyncBars(
			on,
			{
				contracts: [],
				serverId: SERVER,
				stats: { extractions },
				steamId,
				xp: { seasonPassLevel: 0 },
			} as unknown as Parameters<typeof creditSyncBars>[1],
			new Map(),
			1,
			now()
		);

	test("in two syncs at once and again pay once", async () => {
		expect(await sync(3)).toBe(0);
		await Promise.all([sync(5), sync(5)]);
		expect(await sync(5)).toBe(0);
		expect(walletDoc()?.bars).toBe(2 * haul);
		expect(mark()).toBe(5);
	});

	test("a crash between the credits, or before the mark, loses none", async () => {
		await sync(3);
		// The sync's wallet writes: two for each haul, and the mark last. This
		// one ends before the second haul is added.
		await expect(sync(5, before(WALLETS, 4))).rejects.toThrow("Example crash");
		expect(walletDoc()?.bars).toBe(haul);
		expect(mark()).toBe(3);
		await Promise.all([sync(5), sync(5)]);
		expect(walletDoc()?.bars).toBe(2 * haul);
		expect(mark()).toBe(5);

		await expect(sync(7, before(WALLETS, 5))).rejects.toThrow("Example crash");
		expect(walletDoc()?.bars).toBe(4 * haul);
		expect(mark()).toBe(5);
		expect(await sync(7)).toBe(0);
		expect(walletDoc()?.bars).toBe(4 * haul);
		expect(mark()).toBe(7);
	});

	test("are paid in one go with a grant that waits, each once", async () => {
		await sync(3);
		database.seed("renown_reward_grants", [
			{ _id: `${steamId}:example`, bars: 7, kind: "bars", steamId },
		]);
		expect(await sync(5)).toBe(2 * haul + 7);
		expect(await sync(5)).toBe(0);
		expect(walletDoc()?.bars).toBe(2 * haul + 7);
	});

	test("a slower sync never puts the mark back", async () => {
		await sync(3);
		await sync(
			5,
			before(WALLETS, 5, () => sync(8))
		);
		expect(mark()).toBe(8);
		expect(await sync(5)).toBe(0);
		expect(mark()).toBe(8);
		expect(await sync(8)).toBe(0);
		expect(walletDoc()?.bars).toBe(5 * haul);
	});
});
