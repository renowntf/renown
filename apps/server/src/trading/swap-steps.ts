import { headCap } from "@renown/game-data";
import type { Db } from "mongodb";

import type { StoredWallet } from "../bar-store";
import {
	backpackRecord,
	ensureBackpack,
	HEAD_BACKPACKS,
	type StoredBackpack,
	stacksOfRecord,
} from "../head-backpack-store";
import {
	givesOf,
	hasHeads,
	otherSide,
	type StoredTrade,
	totalsOf,
	type TradeGoodsTotals,
	type TradeProblem,
	type TradeSide,
	tradeDayOf,
} from "./trade-model";
import { writeWallet } from "./wallet-trades";

// The steps of a swap. Each one is a single conditional write to one
// document, and leaves its mark in that document's `tradeSteps` in the same
// write, so a step made again finds the mark and does nothing:
//
//   `<trade>:out`   what the merc gives is taken
//   `<trade>:in`    what the merc gets is there
//   `<trade>:back`  what was taken is back, or will never be taken: a slow
//                   request that still wants to take it finds this and stops
//
// drive-trade.ts puts the steps in order.

/** Step marks a document keeps: more than any day's limit of trades makes. */
const STEPS_KEEP = 1000;
const WRITE_TRIES = 25;

function withStep(steps: readonly string[] | undefined, ...marks: string[]) {
	return [...(steps ?? []), ...marks].slice(-STEPS_KEEP);
}

interface SideGoods {
	get: TradeGoodsTotals;
	give: TradeGoodsTotals;
	steamId: string;
}

function goodsOf(trade: StoredTrade, side: TradeSide): SideGoods {
	return {
		get: totalsOf(givesOf(trade, otherSide(side))),
		give: totalsOf(givesOf(trade, side)),
		steamId: trade[side],
	};
}

type Problem = Omit<TradeProblem, "side">;

/** The day's count with this trade in it, or which limit it passes. */
function countedDay(
	wallet: StoredWallet,
	trade: StoredTrade,
	bars: number
): Problem["code"] | StoredWallet["tradeDay"] {
	const day = tradeDayOf(trade.settlingAt ?? trade.createdAt);
	const kept = wallet.tradeDay;
	const today =
		kept && kept.day >= day ? { ...kept } : { bars: 0, day, trades: 0 };
	if (!trade.limits) {
		return kept;
	}
	if (today.trades + 1 > trade.limits.dailyTrades) {
		return "daily-trades";
	}
	if (bars > 0 && today.bars + bars > trade.limits.dailyBars) {
		return "daily-bars";
	}
	return { ...today, bars: today.bars + bars, trades: today.trades + 1 };
}

/** Takes a side's bars and items, once. A problem means nothing was taken. */
async function takeFromWallet(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	now: Date
): Promise<Problem | null> {
	const { get, give, steamId } = goodsOf(trade, side);
	return await writeWallet<Problem | null>(db, steamId, now, async (wallet) => {
		const steps = wallet.tradeSteps ?? [];
		if (steps.includes(`${trade._id}:back`)) {
			return { stop: { code: "busy", itemId: null } };
		}
		if (steps.includes(`${trade._id}:out`)) {
			return { stop: null };
		}
		const moving = new Set(wallet.moving ?? []);
		const owned = new Set(wallet.owned ?? []);
		const stop = (code: Problem["code"], id: string | null = null) => ({
			stop: { code, itemId: id === null ? null : `item:${id}` },
		});
		for (const id of give.items) {
			if (!owned.has(id)) {
				return stop("not-held", id);
			}
		}
		for (const id of get.items) {
			if (owned.has(id)) {
				return stop("owned", id);
			}
		}
		const onTheWay = [...give.items, ...get.items];
		const busy = onTheWay.find((id) => moving.has(id));
		if (busy) {
			return stop("busy", busy);
		}
		if ((wallet.bars ?? 0) < give.bars) {
			return { stop: { code: "not-held", itemId: "bars" } };
		}
		const day = countedDay(wallet, trade, give.bars);
		if (typeof day === "string") {
			return stop(day);
		}
		const gone = new Set(give.items);
		return {
			filter: {
				bars: { $gte: give.bars },
				...(get.items.length > 0 ? { owned: { $nin: get.items } } : {}),
			},
			update: {
				$inc: { bars: 0 - give.bars },
				...(give.items.length > 0
					? { $pull: { owned: { $in: give.items } } }
					: {}),
				$set: {
					holds: (wallet.holds ?? []).filter(
						(hold) => hold.trade !== trade._id
					),
					moving: [...moving, ...onTheWay],
					received: (wallet.received ?? []).filter((id) => !gone.has(id)),
					...(day ? { tradeDay: day } : {}),
					tradeSteps: withStep(steps, `${trade._id}:out`),
				},
			},
		};
	});
}

/** Puts goods on a wallet and marks the step, once. */
async function putInWallet(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	step: "back" | "in",
	now: Date
): Promise<void> {
	const { get, give, steamId } = goodsOf(trade, side);
	await writeWallet<null>(db, steamId, now, async (wallet) => {
		const steps = wallet.tradeSteps ?? [];
		const mark = `${trade._id}:${step}`;
		if (steps.includes(mark)) {
			return { stop: null };
		}
		const holds = (wallet.holds ?? []).filter(
			(hold) => hold.trade !== trade._id
		);
		if (!steps.includes(`${trade._id}:out`)) {
			// Nothing was taken: the mark keeps it so.
			return {
				update: { $set: { holds, tradeSteps: withStep(steps, mark) } },
			};
		}
		const goods = step === "in" ? get : give;
		const done = new Set([...give.items, ...get.items]);
		const day = wallet.tradeDay;
		return {
			update: {
				...(goods.items.length > 0
					? { $addToSet: { owned: { $each: goods.items } } }
					: {}),
				$inc: { bars: goods.bars },
				$set: {
					holds,
					moving: (wallet.moving ?? []).filter((id) => !done.has(id)),
					received: [...new Set([...(wallet.received ?? []), ...goods.items])],
					// A swap that did not happen does not count for the day.
					...(step === "back" && trade.limits && day
						? {
								tradeDay: {
									...day,
									bars: Math.max(0, day.bars - give.bars),
									trades: Math.max(0, day.trades - 1),
								},
							}
						: {}),
					tradeSteps: withStep(steps, mark),
				},
			},
		};
	});
}

type HeadsPlan =
	| { heads: Record<string, number>; mark: string }
	| { stop: Problem | null };

/** Writes a backpack only as it was read, like a banked sack does. */
async function writeBackpack(
	db: Db,
	steamId: string,
	now: Date,
	plan: (heads: Record<string, number>, steps: readonly string[]) => HeadsPlan
): Promise<Problem | null> {
	await ensureBackpack(db, steamId, now);
	const backpacks = db.collection<StoredBackpack>(HEAD_BACKPACKS);
	for (let attempt = 0; attempt < WRITE_TRIES; attempt++) {
		const backpack = await backpacks.findOne({ _id: steamId });
		if (!backpack) {
			break;
		}
		const steps = backpack.tradeSteps ?? [];
		const planned = plan(backpackRecord(backpack), steps);
		if ("stop" in planned) {
			return planned.stop;
		}
		const written = await backpacks.updateOne(
			{ _id: steamId, version: backpack.version },
			{
				$set: {
					stacks: stacksOfRecord(planned.heads),
					tradeSteps: withStep(steps, planned.mark),
					updatedAt: now,
					version: backpack.version + 1,
				},
			}
		);
		if (written.modifiedCount === 1) {
			return null;
		}
	}
	throw new Error("A trade could not write a merc's backpack");
}

function moveHeads(
	heads: Readonly<Record<string, number>>,
	moved: Readonly<Record<string, number>>,
	sign: -1 | 1
): Record<string, number> {
	const next = { ...heads };
	for (const [headId, count] of Object.entries(moved)) {
		next[headId] = (next[headId] ?? 0) + sign * count;
	}
	return next;
}

async function takeFromBackpack(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	now: Date
): Promise<Problem | null> {
	const { get, give, steamId } = goodsOf(trade, side);
	return await writeBackpack(db, steamId, now, (heads, steps) => {
		if (steps.includes(`${trade._id}:back`)) {
			return { stop: { code: "busy", itemId: null } };
		}
		if (steps.includes(`${trade._id}:out`)) {
			return { stop: null };
		}
		for (const [headId, count] of Object.entries(give.heads)) {
			if ((heads[headId] ?? 0) < count) {
				return { stop: { code: "not-held", itemId: `head:${headId}` } };
			}
		}
		const left = moveHeads(heads, give.heads, -1);
		for (const [headId, count] of Object.entries(get.heads)) {
			if ((left[headId] ?? 0) + count > headCap(headId)) {
				return { stop: { code: "full", itemId: `head:${headId}` } };
			}
		}
		return { heads: left, mark: `${trade._id}:out` };
	});
}

async function putInBackpack(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	step: "back" | "in",
	now: Date
): Promise<void> {
	const { get, give, steamId } = goodsOf(trade, side);
	await writeBackpack(db, steamId, now, (heads, steps) => {
		const mark = `${trade._id}:${step}`;
		if (steps.includes(mark)) {
			return { stop: null };
		}
		if (!steps.includes(`${trade._id}:out`)) {
			return { heads, mark };
		}
		// A run's heads may have come in meanwhile: past the cap is fine here,
		// nothing that was agreed is melted.
		return {
			heads: moveHeads(heads, (step === "in" ? get : give).heads, 1),
			mark,
		};
	});
}

/** Whether heads go through the trade at all: else no backpack is touched. */
function movesHeads(trade: StoredTrade): boolean {
	return hasHeads(totalsOf(trade.aGives)) || hasHeads(totalsOf(trade.bGives));
}

/** Takes all a side gives. A problem means the swap has to be undone. */
export async function takeSide(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	now: Date
): Promise<TradeProblem | null> {
	const problem =
		(await takeFromWallet(db, trade, side, now)) ??
		(movesHeads(trade) ? await takeFromBackpack(db, trade, side, now) : null);
	return problem && { ...problem, side };
}

/** Gives a side what the other one gave. Never refuses. */
export async function giveSide(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	now: Date
): Promise<void> {
	await putInWallet(db, trade, side, "in", now);
	if (movesHeads(trade)) {
		await putInBackpack(db, trade, side, "in", now);
	}
}

/** Gives a side its own things back, or makes sure they are never taken. */
export async function undoSide(
	db: Db,
	trade: StoredTrade,
	side: TradeSide,
	now: Date
): Promise<void> {
	await putInWallet(db, trade, side, "back", now);
	if (movesHeads(trade)) {
		await putInBackpack(db, trade, side, "back", now);
	}
}
