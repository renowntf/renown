import {
	FREE_PASS_ITEMS,
	headCap,
	normalizeStacks,
	parseTradeGoods,
	rulesAllow,
	TRADE_MAX_STACKS,
	type TradeRules,
	type TradeStack,
	tradeItemOf,
	tradeKey,
	tradeWorth,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	BAR_LEDGER,
	readWallet,
	type StoredLedgerEntry,
	type StoredWallet,
	settleLedger,
} from "../bar-store";
import { earnedAmong, grantedItemIds } from "../cosmetics-earned";
import { readHeadBackpack } from "../head-backpack-store";
import { SMISSMAS_REWARD_LEDGER } from "../smissmas-store";
import {
	otherSide,
	type StoredTrade,
	type StoredTradeLimits,
	type TradeProblem,
	type TradeProblemCode,
	type TradeSide,
	totalsOf,
	tradeDayOf,
	givesOf,
} from "./trade-model";
import { heldBars, liveHolds, withHold, writeWallet } from "./wallet-trades";

// What a merc can put down, and why not.
//
// An item trades only when the merc paid bars for it or got it in a trade.
// What play, a reward or the season pass gave stays with the merc: the next
// read would give it again, so a trade would make a second one. The same for
// an item that play pays by now, however it came first.

/** What the id of an offer starts with. */
export const OFFER_ID = "o_";
const REWARD_REFUND = "refund:";
const BUY = "buy:";
const AGAIN = /:again:\d+$/;

/** The owned catalog items a merc may hand over, whatever the rules say. */
export async function tradableOwned(
	db: Db,
	steamId: string,
	wallet: StoredWallet | null,
	now: Date
): Promise<Set<string>> {
	const owned = new Set(
		(wallet?.owned ?? []).filter(
			(id) => parseTradeGoods(tradeItemOf(id)) && !wallet?.moving?.includes(id)
		)
	);
	if (owned.size === 0) {
		return owned;
	}
	await settleLedger(db, steamId);
	const [entries, granted, contracts, earned] = await Promise.all([
		db
			.collection<StoredLedgerEntry>(BAR_LEDGER)
			.find({ applied: true, key: /^(?:refund:)?buy:/, steamId })
			.toArray(),
		grantedItemIds(db, steamId),
		db
			.collection<{ items?: unknown; steamId: string }>(SMISSMAS_REWARD_LEDGER)
			.find({ steamId })
			.toArray(),
		earnedAmong(db, steamId, owned, now),
	]);
	const paid = new Set<string>();
	const given = new Set<string>([...granted, ...earned]);
	// A season pass wrote its own id for an item before it wrote the item's.
	for (const { passId, reward } of FREE_PASS_ITEMS) {
		if (given.has(passId)) {
			given.add(reward.cosmeticId);
		}
	}
	for (const { key } of entries) {
		if (key.startsWith(REWARD_REFUND)) {
			// Paid back: the item was a gift after all.
			given.add(key.slice(REWARD_REFUND.length + BUY.length));
		} else {
			paid.add(key.slice(BUY.length).replace(AGAIN, ""));
		}
	}
	for (const row of contracts) {
		for (const id of Array.isArray(row.items) ? row.items : []) {
			given.add(String(id));
		}
	}
	const received = new Set(wallet?.received ?? []);
	return new Set(
		[...owned].filter(
			(id) => !given.has(id) && (received.has(id) || paid.has(id))
		)
	);
}

/** What a merc has free to put down, as stacks by item id. */
export async function freeGoods(
	db: Db,
	steamId: string,
	wallet: StoredWallet | null,
	options: {
		exceptTrade?: string;
		now: Date;
		rules: TradeRules;
		/** The items that may go, when they are known already. */
		tradable?: ReadonlySet<string>;
	}
): Promise<TradeStack[]> {
	const { exceptTrade, now, rules } = options;
	const holds = liveHolds(wallet, now, exceptTrade);
	const heldItems = new Set<string>();
	const heldHeads: Record<string, number> = {};
	for (const hold of holds) {
		const totals = totalsOf(hold.stacks);
		for (const id of totals.items) {
			heldItems.add(id);
		}
		for (const [headId, count] of Object.entries(totals.heads)) {
			heldHeads[headId] = (heldHeads[headId] ?? 0) + count;
		}
	}
	const [items, backpack] = await Promise.all([
		rules.items
			? (options.tradable ?? tradableOwned(db, steamId, wallet, now))
			: new Set<string>(),
		readHeadBackpack(db, steamId),
	]);
	const stacks: TradeStack[] = [
		{
			count: (wallet?.bars ?? 0) - heldBars(wallet, now, exceptTrade),
			itemId: "bars",
		},
		...[...items]
			.filter((id) => !heldItems.has(id))
			.map((id) => ({ count: 1, itemId: tradeItemOf(id) })),
		...backpack.stacks.map(({ count, headId }) => ({
			count: count - (heldHeads[headId] ?? 0),
			itemId: `head:${headId}`,
		})),
	];
	return normalizeStacks(stacks).filter(({ itemId }) => {
		const goods = parseTradeGoods(itemId);
		return goods !== null && rulesAllow(rules, goods);
	});
}

/** What is wrong with a side whoever puts it down: unknown or barred things,
 * two of one item, or too much. */
export function goodsProblem(
	stacks: readonly TradeStack[],
	rules: TradeRules,
	side: TradeSide
): TradeProblem | null {
	const seen = new Set<string>();
	for (const { count, itemId } of stacks) {
		const goods = parseTradeGoods(itemId);
		if (
			!(goods && rulesAllow(rules, goods) && Number.isSafeInteger(count)) ||
			count < 1 ||
			(goods.kind === "item" && (count !== 1 || seen.has(itemId)))
		) {
			return { code: "not-tradable", itemId, side };
		}
		if (goods.kind === "bars" && count > rules.dailyBars) {
			return { code: "daily-bars", itemId, side };
		}
		seen.add(itemId);
	}
	return seen.size > TRADE_MAX_STACKS
		? { code: "too-many", itemId: null, side }
		: null;
}

function missing(
	stacks: readonly TradeStack[],
	free: readonly TradeStack[],
	side: TradeSide
): TradeProblem | null {
	const counts = new Map(free.map((stack) => [stack.itemId, stack.count]));
	// By tradeKey: a head put down under an old id is the head that is free.
	const short = stacks.find(
		({ count, itemId }) => (counts.get(tradeKey(itemId) ?? itemId) ?? 0) < count
	);
	return short ? { code: "not-held", itemId: short.itemId, side } : null;
}

/** The first thing on a side its merc does not have free, or null. Holds
 * nothing: for what has to be known before anything else is looked at. */
export async function freeProblem(
	db: Db,
	put: {
		rules: TradeRules;
		side: TradeSide;
		stacks: readonly TradeStack[];
		steamId: string;
		tradeId: string;
	},
	now: Date
): Promise<TradeProblem | null> {
	const { rules, side, stacks, steamId, tradeId } = put;
	const wallet = await readWallet(db, steamId);
	const free = await freeGoods(db, steamId, wallet, {
		exceptTrade: tradeId,
		now,
		rules,
	});
	return missing(stacks, free, side);
}

/**
 * Holds one side's goods for a trade, or answers what stops it. Bars and
 * items already in another open trade cannot be held twice: every hold asks
 * for the wallet as it was read.
 */
export async function holdGoods(
	db: Db,
	hold: {
		rules: TradeRules;
		side: TradeSide;
		stacks: readonly TradeStack[];
		steamId: string;
		/** An offer's hold: a merc has this many of them at the most. */
		most?: number;
		tradeId: string;
		until: Date;
	},
	now: Date
): Promise<TradeProblem | null> {
	const { most, rules, side, stacks, steamId, tradeId, until } = hold;
	const wrong = goodsProblem(stacks, rules, side);
	if (wrong) {
		return wrong;
	}
	return await writeWallet<TradeProblem>(db, steamId, now, async (wallet) => {
		// Counted from the wallet the write asks for: offers sent together are
		// counted one after the other.
		const offers = liveHolds(wallet, now, tradeId).filter(({ trade }) =>
			trade.startsWith(OFFER_ID)
		);
		if (most !== undefined && offers.length >= most) {
			return { stop: { code: "open-offers", itemId: null, side } };
		}
		const free = await freeGoods(db, steamId, wallet, {
			exceptTrade: tradeId,
			now,
			rules,
		});
		const problem = missing(stacks, free, side);
		if (problem) {
			return { stop: problem };
		}
		const holds = withHold(
			wallet,
			tradeId,
			stacks,
			now,
			until,
			most !== undefined
		);
		return {
			// Bars spent since the read are not there to hold.
			filter: { bars: { $gte: heldBars({ holds }, now) } },
			update: { $set: { holds } },
		};
	});
}

/** What stops one side from taking in what the other gives. */
export async function receiveProblem(
	db: Db,
	steamId: string,
	gives: readonly TradeStack[],
	gets: readonly TradeStack[],
	side: TradeSide
): Promise<TradeProblem | null> {
	const incoming = totalsOf(gets);
	const outgoing = totalsOf(gives);
	const [wallet, backpack] = await Promise.all([
		readWallet(db, steamId),
		readHeadBackpack(db, steamId),
	]);
	const has = new Set(wallet?.owned ?? []);
	const double = incoming.items.find((id) => has.has(id));
	if (double) {
		return { code: "owned", itemId: tradeItemOf(double), side };
	}
	const heads = new Map(
		backpack.stacks.map((stack) => [stack.headId, stack.count])
	);
	const full = Object.entries(incoming.heads).find(
		([headId, count]) =>
			(heads.get(headId) ?? 0) - (outgoing.heads[headId] ?? 0) + count >
			headCap(headId)
	);
	return full ? { code: "full", itemId: `head:${full[0]}`, side } : null;
}

/** The limits a swap agreed to now is held to. */
export function limitsNow(
	trade: Pick<StoredTrade, "waitsUntil">,
	rules: TradeRules,
	now: Date
): StoredTradeLimits {
	const waited =
		trade.waitsUntil && trade.waitsUntil.getTime() <= now.getTime();
	return {
		dailyBars: rules.dailyBars,
		dailyBarsIn: rules.dailyBarsIn,
		dailyTrades: rules.dailyTrades,
		gapBars: rules.waitHours === 0 || waited ? null : rules.gapBars,
	};
}

/** Which limit of the day this swap would pass for the merc who gives. */
export function dayProblem(
	day: StoredWallet["tradeDay"] | null,
	limits: StoredTradeLimits,
	gives: readonly TradeStack[],
	gets: readonly TradeStack[]
): TradeProblemCode | null {
	const out = totalsOf(gives).bars;
	const into = totalsOf(gets).bars;
	const lost = lostWorth(gives, gets);
	if ((day?.trades ?? 0) >= limits.dailyTrades) {
		return "daily-trades";
	}
	if (out > 0 && (day?.bars ?? 0) + out > limits.dailyBars) {
		return "daily-bars";
	}
	if (into > 0 && (day?.barsIn ?? 0) + into > limits.dailyBarsIn) {
		return "daily-bars-in";
	}
	return limits.gapBars !== null &&
		lost > 0 &&
		(day?.lost ?? 0) + lost >= limits.gapBars
		? "gave-much"
		: null;
}

/** What a merc gives more than they get, in bars. */
export function lostWorth(
	gives: readonly TradeStack[],
	gets: readonly TradeStack[]
): number {
	return Math.max(0, tradeWorth(gives) - tradeWorth(gets));
}

/** What would stop a swap now. The steps check it all again as they write.
 * "gave-much" comes last: it only asks for a wait, and nobody waits a day for
 * a swap that something else stops. */
export async function swapProblem(
	db: Db,
	trade: StoredTrade,
	rules: TradeRules,
	now: Date
): Promise<TradeProblem | null> {
	const limits = limitsNow(trade, rules, now);
	let gaveMuch: TradeProblem | null = null;
	for (const side of ["a", "b"] as const) {
		const gives = givesOf(trade, side);
		const steamId = trade[side];
		const wallet = await readWallet(db, steamId);
		const day =
			wallet?.tradeDay?.day === tradeDayOf(now) ? wallet.tradeDay : null;
		const passed = dayProblem(
			day,
			limits,
			gives,
			givesOf(trade, otherSide(side))
		);
		if (passed === "gave-much") {
			gaveMuch ??= { code: passed, itemId: null, side };
		} else if (passed) {
			return { code: passed, itemId: null, side };
		}
		const problem =
			goodsProblem(gives, rules, side) ??
			missing(
				gives,
				await freeGoods(db, steamId, wallet, {
					exceptTrade: trade._id,
					now,
					rules,
				}),
				side
			) ??
			(await receiveProblem(
				db,
				steamId,
				gives,
				givesOf(trade, otherSide(side)),
				side
			));
		if (problem) {
			return problem;
		}
	}
	return gaveMuch;
}
