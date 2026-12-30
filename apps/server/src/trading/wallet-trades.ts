import type { TradeStack } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	COSMETIC_WALLETS,
	ensureWallet,
	type StoredTradeHold,
	type StoredWallet,
} from "../bar-store";
import { pauseAfter, safeCollection } from "./safe-db";
import { type StoredTrade, totalsOf, tradesOf } from "./trade-model";

// What a merc has in trades, on their bar wallet (bar-store.ts):
//
// - `holds`: what is in an open offer or live trade. It cannot go into a
//   second one, and held bars cannot be spent (bar-spend.ts).
// - `moving`: items on their way to or from the merc in a swap that is not
//   finished. They can be neither bought nor traded meanwhile.
// - `received`: items that came by a trade, so they can be traded on.
// - `tradeDay`: what counts against today's limits.
// - `tradeSteps`: the steps of a swap that are done (swap-steps.ts).
// - `tradeRev`: goes up with every write to any of these. Each write asks for
//   the revision it read, so two at once cannot both go through.
//
// Bars and items change outside trades too (a wave's bars, an earned item).
// Those writes only add, and never touch the fields above.

/** How long a hold may be there before its trade is written. */
const NEW_HOLD_MS = 60_000;
/** Tries of one write before the request gives up. */
const WRITE_TRIES = 25;

/** What is live of a wallet's holds. */
export function liveHolds(
	wallet: Pick<StoredWallet, "holds"> | null,
	now: Date,
	exceptTrade?: string
): StoredTradeHold[] {
	return (wallet?.holds ?? []).filter(
		(hold) =>
			hold.trade !== exceptTrade && hold.until.getTime() > now.getTime()
	);
}

export function heldBars(
	wallet: Pick<StoredWallet, "holds"> | null,
	now: Date,
	exceptTrade?: string
): number {
	return liveHolds(wallet, now, exceptTrade).reduce(
		(sum, hold) => sum + totalsOf(hold.stacks).bars,
		0
	);
}

/** The document operators of one trade write, without the revision. */
export interface WalletWrite {
	filter?: Record<string, unknown>;
	update: {
		$addToSet?: Record<string, unknown>;
		$inc?: Record<string, number>;
		$pull?: Record<string, unknown>;
		$set?: Partial<StoredWallet>;
	};
}

/**
 * Writes the trade part of a wallet. `plan` works out the write from the
 * wallet as read, or answers something else to stop with. The write only goes
 * through while no other trade write came in between and its own filter
 * holds; else the wallet is read again.
 */
export async function writeWallet<Stop>(
	db: Db,
	steamId: string,
	now: Date,
	plan: (wallet: StoredWallet) => Promise<{ stop: Stop } | WalletWrite>
): Promise<Stop | null> {
	await ensureWallet(db, steamId, now);
	const wallets = safeCollection<StoredWallet>(db, COSMETIC_WALLETS);
	for (let attempt = 0; attempt < WRITE_TRIES; attempt++) {
		const wallet = await wallets.findOne({ _id: steamId });
		if (!wallet) {
			break;
		}
		const planned = await plan(wallet);
		if ("stop" in planned) {
			return planned.stop;
		}
		const { filter, update } = planned;
		const written = await wallets.updateOne(
			{ _id: steamId, tradeRev: wallet.tradeRev ?? null, ...filter },
			{
				...update,
				$inc: { ...update.$inc, tradeRev: 1 },
				$set: { ...update.$set, updatedAt: now },
			} as never
		);
		if (written.modifiedCount === 1) {
			return null;
		}
		await pauseAfter(attempt);
	}
	throw new Error("A trade could not write a merc's wallet");
}

/** Takes a trade's hold off a wallet. Safe to repeat. */
export async function releaseHold(
	db: Db,
	steamId: string,
	tradeId: string,
	now: Date
): Promise<void> {
	await writeWallet<null>(db, steamId, now, async (wallet) => {
		const holds = wallet.holds ?? [];
		return holds.some((hold) => hold.trade === tradeId)
			? {
					update: {
						$set: { holds: holds.filter((hold) => hold.trade !== tradeId) },
					},
				}
			: { stop: null };
	});
}

/** Whether a trade can still use what is held for it. */
export function isOpenTrade(
	trade: Pick<StoredTrade, "expiresAt" | "status">,
	now: Date
): boolean {
	return (
		trade.status === "settling" ||
		((trade.status === "open" || trade.status === "waiting") &&
			trade.expiresAt.getTime() > now.getTime())
	);
}

/**
 * Takes off the holds of trades that are over: a crash can come between
 * closing a trade and this. A hold is written before its trade, so one whose
 * trade is not there yet stays for a minute.
 */
export async function dropClosedHolds(
	db: Db,
	steamId: string,
	now: Date
): Promise<void> {
	const wallet = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.findOne({ _id: steamId });
	const held = wallet?.holds ?? [];
	if (held.length === 0) {
		return;
	}
	const trades = await tradesOf(db)
		.find({ _id: { $in: held.map((hold) => hold.trade) } })
		.toArray();
	const kept = new Map(trades.map((trade) => [trade._id, trade]));
	const over = new Set<string>();
	for (const hold of held) {
		const trade = kept.get(hold.trade);
		if (
			trade
				? !isOpenTrade(trade, now)
				: now.getTime() - hold.at.getTime() > NEW_HOLD_MS
		) {
			over.add(hold.trade);
		}
	}
	if (over.size === 0) {
		return;
	}
	await writeWallet<null>(db, steamId, now, async (current) => ({
		update: {
			$set: {
				holds: (current.holds ?? []).filter((hold) => !over.has(hold.trade)),
			},
		},
	}));
}

/** The wallet's holds with one trade's replaced. An offer keeps its hold with
 * nothing in it too: the holds are what counts the open offers. */
export function withHold(
	wallet: Pick<StoredWallet, "holds">,
	tradeId: string,
	stacks: readonly TradeStack[],
	at: Date,
	until: Date,
	keepEmpty = false
): StoredTradeHold[] {
	const rest = (wallet.holds ?? []).filter((hold) => hold.trade !== tradeId);
	return stacks.length > 0 || keepEmpty
		? [...rest, { at, stacks: [...stacks], trade: tradeId, until }]
		: rest;
}
