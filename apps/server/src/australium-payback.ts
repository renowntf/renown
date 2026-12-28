import type { Db } from "mongodb";

import {
	BAR_LEDGER,
	COSMETIC_WALLETS,
	creditBars,
	type StoredLedgerEntry,
	type StoredWallet,
} from "./bar-store";

// Gives back the bars of four Australium purchases, once (#350). The Store
// did not say well enough that only the Upgradeable copy of these weapons
// turns gold. The mercs keep the weapon's gold style.
//
// It runs at every start, after the wallets are released, and is safe to run
// again: each purchase is paid back under one ledger key next to its own
// entry, buy:<item> and refund:buy:<item>, and a key counts once
// (creditBars). A crash half way is finished by the next run.
//
// Only the purchases counted on the issue are due. One made later was made
// for the Store to explain, and more than were counted means something is
// wrong, so then nobody is paid.

/** The weapons whose purchase is paid back. */
export const PAYBACK_ITEMS = [
	"australium-grenade-launcher",
	"australium-minigun",
	"australium-stickybomb-launcher",
	"australium-wrench",
] as const;
/** When the purchases were counted. */
export const PAYBACK_UNTIL = new Date("2026-12-28T10:21:59Z");
/** How many there were, at PAYBACK_BARS each: 540 bars in all. */
export const PAYBACK_PURCHASES = 4;
export const PAYBACK_BARS = 135;

/** How a purchase's ledger line starts (spendBars). */
const BOUGHT = /^Bought /;

/** Counts and totals only, for the log. */
export interface AustraliumPayback {
	/** The buyers' balances together, before and after this run. */
	balances: { after: number; before: number };
	/** Purchases found. */
	found: number;
	/** Purchases this run paid back. */
	paid: number;
	/** Found something else than was counted, and paid nobody. */
	refused: boolean;
}

async function balances(db: Db, mercs: string[]): Promise<number> {
	const wallets = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.find({ _id: { $in: mercs } })
		.toArray();
	return wallets.reduce((sum, wallet) => sum + (wallet.bars ?? 0), 0);
}

/** Pays back every purchase that is due and not yet paid back. */
export async function payBackAustraliums(
	db: Db,
	now: Date
): Promise<AustraliumPayback> {
	const purchases = await db
		.collection<StoredLedgerEntry>(BAR_LEDGER)
		.find({
			applied: true,
			at: { $lte: PAYBACK_UNTIL },
			key: { $in: PAYBACK_ITEMS.map((item) => `buy:${item}`) },
		})
		.limit(PAYBACK_PURCHASES + 1)
		.toArray();
	const mercs = [...new Set(purchases.map((entry) => entry.steamId))];
	const before = await balances(db, mercs);
	if (
		purchases.length > PAYBACK_PURCHASES ||
		purchases.some((entry) => entry.amount !== -PAYBACK_BARS)
	) {
		return {
			balances: { after: before, before },
			found: purchases.length,
			paid: 0,
			refused: true,
		};
	}
	let paid = 0;
	for (const entry of purchases) {
		const name = entry.reason.replace(BOUGHT, "");
		if (
			await creditBars(
				db,
				entry.steamId,
				PAYBACK_BARS,
				`Paid back: ${name}`,
				`refund:${entry.key}`,
				now
			)
		) {
			paid += 1;
		}
	}
	return {
		balances: { after: await balances(db, mercs), before },
		found: purchases.length,
		paid,
		refused: false,
	};
}
