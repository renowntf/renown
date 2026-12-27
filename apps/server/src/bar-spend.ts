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
export type SpendRefusal = "owned" | "poor";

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

/**
 * Spends bars on one thing: the balance must cover the price and the wallet
 * must not have it yet, so two buys at once can neither spend twice nor
 * overdraw. Null when this call paid. Throws BarsNotReadyError while the
 * wallets are held.
 */
export async function spendBars(
	db: Db,
	steamId: string,
	buy: BarSpend,
	now: Date
): Promise<SpendRefusal | null> {
	assertBarsReady();
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<StoredWallet & { spells?: string[] }>(
		COSMETIC_WALLETS
	);
	const price = Math.max(0, Math.floor(buy.bars));
	const refusal = async (): Promise<SpendRefusal | null> => {
		const wallet = await wallets.findOne({ _id: steamId });
		if (wallet?.[buy.list]?.includes(buy.value)) {
			return "owned";
		}
		return (wallet?.bars ?? 0) < price ? "poor" : null;
	};
	const refused = await refusal();
	if (refused === "owned") {
		// This may be the buy sent again after a crash.
		await settleLedger(db, steamId);
	}
	if (refused) {
		return refused;
	}
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	const entryId = `${steamId}:${buy.key}`;
	if (price > 0) {
		const terms = {
			amount: -price,
			at: now,
			reason: `Bought ${buy.name}`.slice(0, 200),
		};
		const inserted = await insertOnce(ledger, entryId, {
			...terms,
			applied: false,
			key: buy.key,
			steamId,
		});
		if (!inserted) {
			// Left open by a buy that never paid: today's price and time.
			await ledger.updateOne({ _id: entryId, applied: false }, { $set: terms });
		}
	}
	const spent = await wallets.updateOne(
		{ _id: steamId, bars: { $gte: price }, [buy.list]: { $ne: buy.value } },
		{
			$addToSet: { credited: buy.key, [buy.list]: buy.value },
			$inc: { bars: -price, creditCount: 1 },
			$set: { updatedAt: now },
		}
	);
	if (spent.modifiedCount !== 1) {
		return (await refusal()) ?? "poor";
	}
	if (price > 0) {
		await ledger.updateOne({ _id: entryId }, { $set: { applied: true } });
	}
	return null;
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
