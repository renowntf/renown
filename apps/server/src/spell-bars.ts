import { SPELL_SHOP_ITEMS, type SpellShopItem } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	BAR_LEDGER,
	COSMETIC_WALLETS,
	ensureWallet,
	type StoredLedgerEntry,
} from "./bar-store";
import { assertBarsReady } from "./bars-ready";
import { insertOnce } from "./lib/mongo-once";
import type { ConvertedWallet } from "./shard-conversion";

// Spells and weapon imprints bought with Australium bars (#178). The wallet
// keeps them in `spells`, apart from the Mann Co. items in `owned`:
// "spell:<shop item id>" for a spell bought in !spells, "imprint:<shop item
// id>" for an imprint bought in !armory or on the site. The game server reads
// them back with its player config and marks them owned in game.

export type SpellBuyKind = "imprint" | "spell";

export function spellOwnedKey(kind: SpellBuyKind, itemId: string): string {
	return `${kind}:${itemId}`;
}

/** The shop item a purchase names, or null when that kind cannot buy it. */
export function spellShopItem(
	itemId: string,
	kind: SpellBuyKind
): SpellShopItem | null {
	const item = SPELL_SHOP_ITEMS.find((candidate) => candidate.id === itemId);
	if (!item || (kind === "spell" && !item.spellId)) {
		return null;
	}
	return item;
}

export type SpellSpend =
	| { bars: number; charged: boolean; refused: null }
	| { bars: number; refused: "poor" };

async function balance(db: Db, steamId: string): Promise<number> {
	const wallet = await db
		.collection<ConvertedWallet>(COSMETIC_WALLETS)
		.findOne({ _id: steamId });
	return Math.max(0, Math.floor(wallet?.bars ?? 0));
}

/**
 * Spends bars on a spell or imprint in one conditional write: the balance
 * must cover the price and the wallet must not have it yet, so two buys at
 * once neither spend twice nor overdraw. Already in the wallet answers
 * charged false: the merc gets it again without paying. The debit goes in
 * the ledger keyed buy:<kind>:<item>. Throws BarsNotReadyError while the
 * wallets are held.
 */
export async function spendBarsOnSpell(
	db: Db,
	steamId: string,
	item: SpellShopItem,
	kind: SpellBuyKind,
	now: Date
): Promise<SpellSpend> {
	assertBarsReady();
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<ConvertedWallet>(COSMETIC_WALLETS);
	const key = spellOwnedKey(kind, item.id);
	const price = Math.max(0, Math.floor(item.costBars));
	const spent = await wallets.updateOne(
		{ _id: steamId, bars: { $gte: price }, spells: { $ne: key } },
		{
			$addToSet: { spells: key },
			$inc: { bars: -price },
			$set: { updatedAt: now },
		}
	);
	if (spent.modifiedCount !== 1) {
		const wallet = await wallets.findOne({ _id: steamId });
		const bars = Math.max(0, Math.floor(wallet?.bars ?? 0));
		return wallet?.spells?.includes(key)
			? { bars, charged: false, refused: null }
			: { bars, refused: "poor" };
	}
	if (price > 0) {
		const ledgerKey = `buy:${key}`;
		await insertOnce(
			db.collection<StoredLedgerEntry>(BAR_LEDGER),
			`${steamId}:${ledgerKey}`,
			{
				amount: -price,
				applied: true,
				at: now,
				key: ledgerKey,
				reason: `Bought ${item.label}`.slice(0, 200),
				steamId,
			}
		);
	}
	return { bars: await balance(db, steamId), charged: true, refused: null };
}

/** The shop item ids a wallet holds of one kind. */
export function walletSpellItems(
	wallet: Pick<ConvertedWallet, "spells"> | null,
	kind: SpellBuyKind
): string[] {
	const prefix = `${kind}:`;
	const known = new Set(SPELL_SHOP_ITEMS.map((item) => item.id));
	return (wallet?.spells ?? [])
		.filter((key) => key.startsWith(prefix))
		.map((key) => key.slice(prefix.length))
		.filter((id) => known.has(id));
}
