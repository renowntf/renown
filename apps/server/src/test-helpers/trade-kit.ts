import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	setDefaultTimeout,
} from "bun:test";
import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	DEFAULT_TRADE_RULES,
	ROBOT_HEAD_KINDS,
	type TradeRules,
	type TradeStack,
	tradableToday,
	tradeHeadOf,
	tradeItemOf,
} from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredLedgerEntry, StoredWallet } from "../bar-store";
import {
	ada,
	admin,
	ben,
	cal,
	database,
	mod,
	START,
	type TestMerc,
	useChatRoutes,
} from "../chat-routes-harness";
import type { StoredBackpack } from "../head-backpack-store";
import { testEnv } from "../renown-routes-harness";
import type { StoredTrade } from "../trading/trade-model";
import { crash } from "./interrupted-db";
import { addRow } from "./staff-session";

// What the trade tests share: three mercs with bars, items and heads, the
// deal they make, and a database that stops at any write. Example data only.

export const { closeOffer, createOffer, OPEN_OFFERS_MAX } = await import(
	"../trading/offers"
);
export const { acceptOffer } = await import("../trading/accept-offer");
export const { driveTrade } = await import("../trading/drive-trade");
export const { reverseTrade } = await import("../trading/reversal");
export const { sweepTrades } = await import("../trading/sweep");
export const { saveTradeRules } = await import("../trading/rules-log");
export const { dropClosedHolds } = await import("../trading/wallet-trades");
export const { isRefusal } = await import("../trading/trade-model");
export const { setTradingOpen } = await import("../trading/trading-open");
export const { creditBars } = await import("../bar-store");
export const { buyCosmetic, equipCosmetic, grantEarnedCosmetics } =
	await import("../cosmetics-store");
export const { bankRunHeads } = await import("../head-backpack-store");
const { tradeLookRate } = await import("../routes/trades-gate");
const { tradeReportRate } = await import("../trading/trade-reports");

export const db = database as unknown as Db;
export const now = new Date(START);
export const later = (ms: number) => new Date(START + ms);
const TRADERS = [ada, ben, cal] as const;

/** The rules of these tests: a swap needs no wait, so one test can make many.
 * The waits have their own tests (trading-waits.test.ts). */
export const KIT_RULES: TradeRules = { ...DEFAULT_TRADE_RULES, waitHours: 0 };

export function barsOf({ source }: CosmeticItem): number {
	return source.kind === "bars" ? source.bars : 0;
}

const SOLD = COSMETIC_CATALOG.filter(({ id }) =>
	tradableToday(KIT_RULES, tradeItemOf(id))
);

/** An item that trades, by its place among them. */
function sold(index: number): CosmeticItem {
	const item = SOLD[index];
	if (!item) {
		throw new Error("The Store sells too little");
	}
	return item;
}
/** One tradable item of each kind there is. */
export const ONE_OF_EACH: readonly CosmeticItem[] = [
	...new Map(SOLD.map((item) => [item.kind, item])).values(),
];
export const HAT = sold(0);
export const FRAME = sold(1);
/** An item 27 bars buy, that 10 do not. */
export const THIRD = (() => {
	const found = SOLD.slice(2).find(
		(entry) => barsOf(entry) > 10 && barsOf(entry) <= 27
	);
	if (!found) {
		throw new Error("The Store has no cheap item");
	}
	return found;
})();

function headOf(size: string): string {
	const kind = ROBOT_HEAD_KINDS.find((entry) => entry.size === size);
	if (!kind) {
		throw new Error(`No ${size} heads`);
	}
	return kind.id;
}
export const HEAD = headOf("robot");
export const BIG = headOf("giant");

export const bars = (count: number): TradeStack => ({ count, itemId: "bars" });
export const item = ({ id }: CosmeticItem): TradeStack => ({
	count: 1,
	itemId: tradeItemOf(id),
});
export const heads = (id: string, count: number): TradeStack => ({
	count,
	itemId: tradeHeadOf(id),
});

// Mercs ----------------------------------------------------------------------

/** The bars each merc started a test with. */
const started = new Map<string, number>();

/** A merc who may trade, with things they paid for. */
export function seedMerc(
	merc: TestMerc,
	has: {
		bars?: number;
		heads?: Record<string, number>;
		items?: readonly CosmeticItem[];
		wallet?: Partial<StoredWallet>;
	} = {}
): void {
	const { steamId } = merc;
	const items = has.items ?? [];
	started.set(steamId, has.bars ?? 0);
	addRow("renown_cosmetics", {
		_id: steamId,
		bars: has.bars ?? 0,
		createdAt: now,
		creditCount: 0,
		credited: [],
		equipped: {},
		owned: items.map((entry) => entry.id),
		updatedAt: now,
		...has.wallet,
	});
	for (const entry of items) {
		addRow("renown_bar_ledger", {
			_id: `${steamId}:buy:${entry.id}`,
			amount: -barsOf(entry),
			applied: true,
			at: later(-60_000),
			key: `buy:${entry.id}`,
			reason: `Bought ${entry.name}`,
			seeded: true,
			steamId,
		});
	}
	addRow("renown_head_backpacks", {
		_id: steamId,
		banked: [],
		collected: 0,
		createdAt: now,
		meltedBars: 0,
		stacks: Object.entries(has.heads ?? {}).map(([headId, count]) => ({
			count,
			headId,
		})),
		steamId,
		updatedAt: now,
		version: 0,
	});
	for (const run of [1, 2, 3]) {
		addRow("renown_run_sessions", {
			_id: `${steamId}:run-${run}`,
			completed: true,
			runId: `run-${run}`,
			serverId: "teufort-01",
			steamId,
		});
	}
}

/** Everything gone, the accounts back: a fresh start inside one test. */
export function startOver(): void {
	database.clear();
	started.clear();
	database.seed(
		"account",
		[...TRADERS, admin, mod].map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		}))
	);
	database.seed(
		"user",
		[...TRADERS, admin, mod].map(({ id, name }) => ({ _id: id, name }))
	);
	database.seed("renown_trade_rules", [
		{ _id: "rules", rev: 0, rules: KIT_RULES },
	]);
}

/** What the two mercs of the deal have before it. */
export function seedDeal(): void {
	startOver();
	seedMerc(ada, { bars: 100, heads: { [HEAD]: 5 }, items: [HAT] });
	seedMerc(ben, { bars: 20, heads: { [BIG]: 2 }, items: [FRAME] });
	seedMerc(cal, { bars: 50 });
}

export const ADA_GIVES = [bars(40), item(HAT), heads(HEAD, 2)];
export const BEN_GIVES = [bars(15), item(FRAME), heads(BIG, 1)];
export const BEFORE = {
	ada: { bars: 100, heads: { [HEAD]: 5 }, items: [HAT.id] },
	ben: { bars: 20, heads: { [BIG]: 2 }, items: [FRAME.id] },
};
export const AFTER = {
	ada: { bars: 75, heads: { [BIG]: 1, [HEAD]: 3 }, items: [FRAME.id] },
	ben: { bars: 45, heads: { [BIG]: 1, [HEAD]: 2 }, items: [HAT.id] },
};

function row(name: string, id: string) {
	return database.documents(name).find((doc) => doc._id === id);
}
export const walletOf = (merc: TestMerc) =>
	row("renown_cosmetics", merc.steamId) as unknown as StoredWallet;
export const tradeRow = (id: string) =>
	row("renown_trades", id) as unknown as StoredTrade;

export interface Holdings {
	bars: number;
	heads: Record<string, number>;
	items: string[];
}

export function holdings(merc: TestMerc): Holdings {
	const wallet = walletOf(merc);
	const pack = row("renown_head_backpacks", merc.steamId) as unknown as
		| StoredBackpack
		| undefined;
	return {
		bars: wallet.bars,
		heads: Object.fromEntries(
			(pack?.stacks ?? []).map((stack) => [stack.headId, stack.count])
		),
		items: [...wallet.owned].sort(),
	};
}
export const both = () => ({ ada: holdings(ada), ben: holdings(ben) });

/** What the bar ledger says a merc has: the start and every entry since. */
export function barsByLedger(merc: TestMerc): number {
	const entries = database.documents(
		"renown_bar_ledger"
	) as unknown as (StoredLedgerEntry & { seeded?: boolean })[];
	return entries
		.filter(
			(entry) =>
				entry.steamId === merc.steamId && entry.applied && !entry.seeded
		)
		.reduce((sum, entry) => sum + entry.amount, started.get(merc.steamId) ?? 0);
}

/** All there is of the three together, items with every copy. */
export function world(): Holdings {
	const all = TRADERS.map(holdings);
	const total: Record<string, number> = {};
	for (const { heads: own } of all) {
		for (const [id, count] of Object.entries(own)) {
			total[id] = (total[id] ?? 0) + count;
		}
	}
	return {
		bars: all.reduce((sum, one) => sum + one.bars, 0),
		heads: total,
		items: all.flatMap((one) => one.items).sort(),
	};
}

/** After a trade is over: the ledger agrees with every wallet, no wallet is
 * below zero, and nothing is left on its way or held for it. */
export async function expectTidy(id: string): Promise<void> {
	for (const merc of TRADERS) {
		const wallet = walletOf(merc);
		expect(wallet.bars).toBe(barsByLedger(merc));
		expect(wallet.bars).toBeGreaterThanOrEqual(0);
		expect(wallet.moving ?? []).toEqual([]);
		expect(new Set(wallet.owned).size).toBe(wallet.owned.length);
		await dropClosedHolds(db, merc.steamId, now);
		if (tradeRow(id)?.status !== "open") {
			const holds = walletOf(merc).holds ?? [];
			expect(holds.filter((hold) => hold.trade === id)).toEqual([]);
		}
	}
}

// Deals ----------------------------------------------------------------------

export function draft(
	to: TestMerc,
	give: readonly TradeStack[],
	get: readonly TradeStack[],
	key = "example-press-1",
	counterOf: string | null = null
) {
	return { counterOf, get, give, key, message: "", to: to.steamId };
}

/** An offer that must be taken. */
export async function offered(
	from: TestMerc,
	to: TestMerc,
	give: readonly TradeStack[],
	get: readonly TradeStack[],
	key?: string,
	at: Date = now
): Promise<StoredTrade> {
	const made = await createOffer(
		db,
		from.steamId,
		draft(to, give, get, key),
		at
	);
	if (!made || isRefusal(made)) {
		throw new Error(made?.error ?? "No offer was made");
	}
	return made;
}

export const dealOffered = () => offered(ada, ben, ADA_GIVES, BEN_GIVES);

/** The deal, made. */
export async function dealDone(): Promise<StoredTrade> {
	const offer = await dealOffered();
	const done = await acceptOffer(db, ben.steamId, offer._id, offer.hash, now);
	if (!done || isRefusal(done)) {
		throw new Error(done?.error ?? "No trade was made");
	}
	return done;
}

/** What a call was refused with, or null when it went through. */
export function refused(result: unknown): string | null {
	return isRefusal(result) ? result.error : null;
}

// A stop or a rival at any write ----------------------------------------------

const WRITES = [
	"deleteMany",
	"deleteOne",
	"findOneAndUpdate",
	"insertMany",
	"insertOne",
	"replaceOne",
	"updateOne",
] as const;

/**
 * The database for one request, with `act` right before its `nth` write to
 * any collection. `stop` ends the request there: every write after it fails.
 * With `stopAt` the request ends at that later write too.
 */
export function watchedDb(
	nth: number,
	act: (stop: () => never) => unknown,
	stopAt = 0
) {
	let seen = 0;
	let dead = false;
	const stop = (): never => {
		dead = true;
		return crash();
	};
	const collection = (name: string) => {
		const plain = database.collection(name) as unknown as Record<
			string,
			(...args: unknown[]) => Promise<unknown>
		>;
		const watched = { ...plain };
		for (const write of WRITES) {
			watched[write] = async (...args) => {
				if (dead) {
					crash();
				}
				seen += 1;
				if (seen === nth) {
					await act(stop);
				}
				if (seen === stopAt) {
					stop();
				}
				return await plain[write]?.(...args);
			};
		}
		return watched;
	};
	return {
		db: { collection } as unknown as Db,
		/** Whether the request came as far as that write. */
		reached: () => seen >= nth,
		/** How many writes the request has tried. */
		seen: () => seen,
	};
}

/** Runs a request that dies right before its `nth` write. False when it has
 * fewer writes, so it went through. */
export async function dies(
	nth: number,
	request: (db: Db) => Promise<unknown>
): Promise<boolean> {
	const watched = watchedDb(nth, (stop) => stop());
	try {
		await request(watched.db);
	} catch {
		// The crash.
	}
	return watched.reached();
}

/** Tells `story` for the first write, the second and so on, until the request
 * has no more. Answers how many there were. */
export async function atEveryWrite(
	story: (nth: number) => Promise<boolean>
): Promise<number> {
	let nth = 1;
	while (await story(nth)) {
		nth += 1;
		if (nth > 300) {
			throw new Error("The request never ends");
		}
	}
	return nth - 1;
}

/** Call once at the top of a trade test file: trading is on for it only. */
export function useTrades(): void {
	useChatRoutes();
	// A story told again for every single write takes its time.
	setDefaultTimeout(60_000);
	const open = (on: boolean) => {
		testEnv.RENOWN_TRADING = on ? "on" : "off";
		setTradingOpen(on);
	};
	beforeAll(() => open(true));
	beforeEach(() => {
		open(true);
		tradeLookRate.forget();
		tradeReportRate.forget();
		seedDeal();
	});
	afterAll(() => open(false));
}
