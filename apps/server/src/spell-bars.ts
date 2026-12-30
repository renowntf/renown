import { SPELL_SHOP_ITEMS, type SpellShopItem } from "@renown/game-data";
import type { Db } from "mongodb";

import { spendBars } from "./bar-spend";
import { COSMETIC_WALLETS } from "./bar-store";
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
 * Spends bars on a spell or imprint, once (bar-spend.ts spendBars). Already
 * in the wallet answers charged false: the merc gets it again without
 * paying. The debit goes in the ledger keyed buy:<kind>:<item>. Throws
 * BarsNotReadyError while the wallets are held.
 */
export async function spendBarsOnSpell(
	db: Db,
	steamId: string,
	item: SpellShopItem,
	kind: SpellBuyKind,
	now: Date
): Promise<SpellSpend> {
	const key = spellOwnedKey(kind, item.id);
	const refused = await spendBars(
		db,
		steamId,
		{
			bars: item.costBars,
			key: `buy:${key}`,
			list: "spells",
			name: item.label,
			value: key,
		},
		now
	);
	const bars = await balance(db, steamId);
	// Bars in an open trade are not there to spend.
	return refused === "poor" || refused === "held"
		? { bars, refused: "poor" }
		: { bars, charged: refused === null, refused: null };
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
