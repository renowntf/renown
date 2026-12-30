import type { Db } from "mongodb";

import {
	BAR_LEDGER,
	COSMETIC_WALLETS,
	ensureWallet,
	type StoredLedgerEntry,
	type StoredWallet,
	settleLedger,
} from "./bar-store";
import { assertBarsReady } from "./bars-ready";
import { insertOnce } from "./lib/mongo-once";
import { tradingOpen } from "./trading/trading-open";
import { dropClosedHolds, heldBars } from "./trading/wallet-trades";

// Spending Australium bars (the wallet and the ledger are in bar-store.ts).
//
// A spend is three writes, like a credit:
//   1. the ledger entry is inserted once (applied: false);
//   2. the wallet pays and takes the item in one conditional write, which
//      also keeps the entry's key in `credited`;
//   3. the ledger entry is marked applied.
// A crash after 1 took nothing: the entry stays open, which means not paid,
// and the next buy goes on with it. After a crash between 2 and 3 the merc
// has the item, and the key in the wallet tells the next read, sync or buy
// to mark the entry (settleLedger). Nothing is paid twice, because 2 only
// goes through while the wallet does not have the item.

/** Why a spend did not go through. */
export type SpendRefusal =
	/** The bars are there, but they lie in an open trade. */
	"held" | "owned" | "poor";

/** One thing to buy, once. */
export interface BarSpend {
	bars: number;
	/** Its ledger key. */
	key: string;
	/** The wallet's list it goes in. */
	list: "owned" | "spells";
	name: string;
	/** What the list keeps. */
	value: string;
}

type SpendWallet = StoredWallet & { spells?: string[] };

/** Tries of a spend while a trade writes the same wallet. */
const SPEND_TRIES = 5;

/**
 * The ledger key of a buy. An item that was bought before and traded away can
 * be bought again: that is a new spend, so it needs a key of its own.
 */
async function openKey(
	db: Db,
	steamId: string,
	buy: BarSpend
): Promise<string> {
	if (buy.list !== "owned") {
		return buy.key;
	}
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	let key = buy.key;
	for (let again = 1; ; again++) {
		const entry = await ledger.findOne({ _id: `${steamId}:${key}` });
		if (!entry?.applied) {
			return key;
		}
		key = `${buy.key}:again:${again}`;
	}
}

/**
 * Spends bars on one thing: the balance must cover the price and the wallet
 * must not have it yet, so two buys at once can neither spend twice nor
 * overdraw. Bars that lie in an open trade stay there. Null when this call
 * paid. Throws BarsNotReadyError while the wallets are held.
 */
export async function spendBars(
	db: Db,
	steamId: string,
	buy: BarSpend,
	now: Date
): Promise<SpendRefusal | null> {
	assertBarsReady();
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<SpendWallet>(COSMETIC_WALLETS);
	const price = Math.max(0, Math.floor(buy.bars));
	const read = async (): Promise<{
		refused: SpendRefusal | null;
		wallet: SpendWallet | null;
	}> => {
		const wallet = (await wallets.findOne({ _id: steamId })) ?? null;
		const bars = wallet?.bars ?? 0;
		if (
			wallet?.[buy.list]?.includes(buy.value) ||
			// On its way in or out of the backpack in a trade.
			(buy.list === "owned" && wallet?.moving?.includes(buy.value))
		) {
			return { refused: "owned", wallet };
		}
		if (bars < price) {
			return { refused: "poor", wallet };
		}
		return {
			refused:
				tradingOpen() && bars - heldBars(wallet, now) < price ? "held" : null,
			wallet,
		};
	};
	let { refused, wallet } = await read();
	if (refused === "held") {
		// Maybe held for a trade that is over.
		await dropClosedHolds(db, steamId, now);
		({ refused, wallet } = await read());
	}
	if (refused === "owned" || (wallet?.tradeSteps?.length ?? 0) > 0) {
		// This may be the buy sent again after a crash.
		await settleLedger(db, steamId);
	}
	if (refused) {
		return refused;
	}
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	const key = await openKey(db, steamId, buy);
	const entryId = `${steamId}:${key}`;
	if (price > 0) {
		const terms = {
			amount: -price,
			at: now,
			reason: `Bought ${buy.name}`.slice(0, 200),
		};
		const inserted = await insertOnce(ledger, entryId, {
			...terms,
			applied: false,
			key,
			steamId,
		});
		if (!inserted) {
			// Left open by a buy that never paid: today's price and time.
			await ledger.updateOne({ _id: entryId, applied: false }, { $set: terms });
		}
	}
	for (let attempt = 0; attempt < SPEND_TRIES; attempt++) {
		const spent = await wallets.updateOne(
			{
				_id: steamId,
				bars: { $gte: price },
				credited: { $ne: key },
				[buy.list]: { $ne: buy.value },
				moving: { $ne: buy.value },
				// What is held was read above: a trade may hold more since.
				...(tradingOpen() ? { tradeRev: wallet?.tradeRev ?? null } : {}),
			},
			{
				$addToSet: { credited: key, [buy.list]: buy.value },
				$inc: { bars: -price, creditCount: 1 },
				$set: { updatedAt: now },
			}
		);
		if (spent.modifiedCount === 1) {
			if (price > 0) {
				await ledger.updateOne({ _id: entryId }, { $set: { applied: true } });
			}
			return null;
		}
		({ refused, wallet } = await read());
		if (refused) {
			return refused;
		}
		if (wallet?.credited?.includes(key)) {
			// The same buy at the same time paid, and the item is traded on.
			return "owned";
		}
	}
	return "poor";
}

/** Buys one Mann Co. item, in the ledger as buy:<itemId>. */
export function spendBarsOnItem(
	db: Db,
	steamId: string,
	item: { bars: number; id: string; name: string },
	now: Date
): Promise<SpendRefusal | null> {
	return spendBars(
		db,
		steamId,
		{
			bars: item.bars,
			key: `buy:${item.id}`,
			list: "owned",
			name: item.name,
			value: item.id,
		},
		now
	);
}
