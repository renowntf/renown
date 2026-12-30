// What trades in the first version, beside tokens: what the API itself keeps.
//
// - `bars`: Australium bars, any whole number of them;
// - `item:<catalog id>`: a Mann Co. item somebody bought with bars;
// - `head:<head id>`: robot heads from the backpack.
//
// Tokens have item ids too (stacks.ts), but the game servers keep them, so
// the API cannot move them yet and refuses them (parseTradeGoods).

import { COSMETIC_CATALOG, cosmeticItem } from "../cosmetics";
import type { CosmeticItem, CosmeticKind } from "../cosmetics/types";
import {
	currentHeadId,
	parseRobotHeadId,
	ROBOT_HEAD_KINDS,
	robotHeadKind,
} from "../robot-heads";

/** The item id of Australium bars on a side of a trade. */
export const TRADE_BARS_ID = "bars";
const ITEM_PREFIX = "item:";
const HEAD_PREFIX = "head:";

export type TradeGoods =
	| { kind: "bars" }
	| { headId: string; kind: "head" }
	| { item: CosmeticItem; kind: "item" };

/** The kinds that trade. A new kind stays out until it is put here. Titles
 * say what a merc did, so they are not on the list. */
const TRADABLE_KINDS: ReadonlySet<CosmeticKind> = new Set<CosmeticKind>([
	"australium",
	"backdrop",
	"banner",
	"frame",
	"hat",
	"model",
	"nameplate",
	"noisemaker",
	"paint",
	"pose",
	"profileEffect",
	"sheen",
	"unusual",
]);

/**
 * Whether one copy of a catalog item can trade at all: sold for bars, held
 * once and kept. Items everybody has, and items only play gives, never trade.
 * The API also asks how the merc got their copy: one from play or from a
 * season pass stays with them.
 */
export function isTradableCosmetic(item: CosmeticItem): boolean {
	return (
		item.source.kind === "bars" &&
		item.source.bars > 0 &&
		item.consumable !== true &&
		item.requires === undefined &&
		TRADABLE_KINDS.has(item.kind)
	);
}

/** Reads the id of bars, an item or a head. Null for all else, tokens too. An
 * old head id reads as the head it is now (currentHeadId). */
export function parseTradeGoods(itemId: string): TradeGoods | null {
	if (itemId === TRADE_BARS_ID) {
		return { kind: "bars" };
	}
	if (itemId.startsWith(ITEM_PREFIX)) {
		const item = cosmeticItem(itemId.slice(ITEM_PREFIX.length));
		return item && isTradableCosmetic(item) ? { item, kind: "item" } : null;
	}
	if (itemId.startsWith(HEAD_PREFIX)) {
		const headId = itemId.slice(HEAD_PREFIX.length);
		return parseRobotHeadId(headId)
			? { headId: currentHeadId(headId), kind: "head" }
			: null;
	}
	return null;
}

export function tradeItemOf(catalogId: string): string {
	return `${ITEM_PREFIX}${catalogId}`;
}

export function tradeHeadOf(headId: string): string {
	return `${HEAD_PREFIX}${headId}`;
}

const ITEM_ORDER = new Map(
	COSMETIC_CATALOG.map((item, index) => [item.id, index])
);
const HEAD_ORDER = new Map(
	ROBOT_HEAD_KINDS.map((kind, index) => [kind.id, index])
);

/** Bars first, then items as on the shelf, then heads; all before tokens. */
export function tradeGoodsOrder(goods: TradeGoods): number {
	switch (goods.kind) {
		case "bars":
			return -3_000_000;
		case "item":
			return -2_000_000 + (ITEM_ORDER.get(goods.item.id) ?? 0);
		default:
			return (
				-1_000_000 + (HEAD_ORDER.get(goods.headId) ?? ROBOT_HEAD_KINDS.length)
			);
	}
}

/** One stack in words: "40 Australium bars", "Team Captain", "3 Soldier heads". */
export function tradeStackWords(stack: {
	count: number;
	itemId: string;
}): string {
	const goods = parseTradeGoods(stack.itemId);
	switch (goods?.kind) {
		case "bars":
			return stack.count === 1
				? "1 Australium bar"
				: `${stack.count} Australium bars`;
		case "item":
			return goods.item.name;
		case "head": {
			const label = robotHeadKind(goods.headId)?.label ?? "Robot";
			return stack.count === 1
				? `${label} head`
				: `${stack.count} ${label} heads`;
		}
		default:
			return "Unknown item";
	}
}
