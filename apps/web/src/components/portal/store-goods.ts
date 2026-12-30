// What stands on the Mann Co. Store's shelves, as one list: every Catalog
// item and taunt sold for Australium bars is a "good", so the item grid, the featured
// shelf and the cart read prices, classes and ownership the same way.
// Pure helpers only: the filters, the sort orders, the pages of the grid and
// this week's featured goods.

import type { SeasonalThemeId } from "@renown/game-data";

import type {
	CosmeticItem,
	CosmeticKind,
	CosmeticQuality,
	CosmeticSource,
} from "../cosmetics/types";
import {
	LOBBY_TAUNTS,
	type LobbyTaunt,
	type Owned,
	ownedSet,
	ownsTaunt,
} from "../lobby/taunts";
import { type HatFilter, priceOf } from "./locker-view-items";

/** A shelf of goods: a cosmetic kind, or the taunts. */
export type GoodType = CosmeticKind | "taunts";

export interface StoreGood {
	/** Its price in Australium bars. */
	bars: number;
	blurb: string;
	/** The classes it is for, lower case; none means every class. */
	classes: readonly string[];
	/** Its Catalog item id: what the buy call takes. */
	id: string;
	/** True for an item of the running season. */
	isNew: boolean;
	/** A card or weapon cosmetic, or null for a taunt. */
	item: CosmeticItem | null;
	name: string;
	/** Its place in the Catalog, the order Mann Co. shelves it in. */
	order: number;
	quality: CosmeticQuality | null;
	taunt: LobbyTaunt | null;
	type: GoodType;
}

/** Every Catalog item sold for Australium bars. */
export function cosmeticGoods(
	catalog: readonly CosmeticItem[],
	seasonId: string
): StoreGood[] {
	return catalog.flatMap((item, order): StoreGood[] => {
		const price = priceOf(item);
		return price === null
			? []
			: [
					{
						bars: price,
						blurb: item.blurb,
						classes: (item.classes ?? []).map((entry) => entry.toLowerCase()),
						id: item.id,
						isNew: item.season === seasonId,
						item,
						name: item.name,
						order,
						quality: item.quality,
						taunt: null,
						type: item.kind,
					},
				];
	});
}

/** Every taunt the Catalog sells for Australium bars. */
export function tauntGoods(
	sources: ReadonlyMap<string, CosmeticSource>,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): StoreGood[] {
	return taunts.flatMap((taunt, order): StoreGood[] => {
		const source = taunt.itemId ? sources.get(taunt.itemId) : undefined;
		if (!taunt.itemId || source?.kind !== "bars") {
			return [];
		}
		return [
			{
				bars: source.bars,
				blurb: taunt.line,
				// A taunt for all nine classes names none.
				classes: taunt.classes ?? [],
				id: taunt.itemId,
				isNew: false,
				item: null,
				name: taunt.name,
				order,
				quality: null,
				taunt,
				type: "taunts",
			},
		];
	});
}

/** True for a good the merc has: its item, or a pose that grants the taunt. */
export function ownsGood(good: StoreGood, owned: Owned): boolean {
	return good.taunt
		? ownsTaunt(good.taunt, owned)
		: ownedSet(owned).has(good.id);
}

export function fitsGoodClass(good: StoreGood, filter: HatFilter): boolean {
	return (
		filter === "all" ||
		good.classes.length === 0 ||
		good.classes.includes(filter)
	);
}

export const STORE_SORTS = [
	{ id: "new", label: "New first" },
	{ id: "low", label: "Lowest price" },
	{ id: "high", label: "Highest price" },
	{ id: "name", label: "A to Z" },
] as const;
export type StoreSort = (typeof STORE_SORTS)[number]["id"];

/**
 * The goods in the order asked for. Whatever the order, what you own goes
 * last: a store shows what it can still sell you first.
 */
export function sortGoods(
	goods: readonly StoreGood[],
	sort: StoreSort,
	owned: Owned = []
): StoreGood[] {
	const has = ownedSet(owned);
	const mine = (good: StoreGood) => (ownsGood(good, has) ? 1 : 0);
	const by: Record<StoreSort, (a: StoreGood, b: StoreGood) => number> = {
		high: (a, b) => b.bars - a.bars,
		low: (a, b) => a.bars - b.bars,
		name: (a, b) => a.name.localeCompare(b.name, "en"),
		new: (a, b) => Number(b.isNew) - Number(a.isNew),
	};
	return [...goods].sort(
		(a, b) => mine(a) - mine(b) || by[sort](a, b) || a.order - b.order
	);
}

export interface GoodsPage {
	goods: readonly StoreGood[];
	/** The page shown, from 0: the one asked for, held inside the range. */
	page: number;
	pages: number;
}

/** One page of the grid. An empty shelf is one empty page. */
export function pageOfGoods(
	goods: readonly StoreGood[],
	page: number,
	size: number
): GoodsPage {
	const per = Math.max(1, Math.floor(size));
	const pages = Math.max(1, Math.ceil(goods.length / per));
	const at = Math.min(pages - 1, Math.max(0, Math.floor(page)));
	return { goods: goods.slice(at * per, at * per + per), page: at, pages };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** Monday 5 January 1970, 00:00 UTC: weeks turn over on Mondays. */
const FIRST_MONDAY_MS = 4 * 24 * 60 * 60 * 1000;

/** The week a moment falls in, counted from the first Monday of 1970. */
export function storeWeekOf(now: number): number {
	return Math.floor((now - FIRST_MONDAY_MS) / WEEK_MS);
}

/** A small repeatable number from a week and a good: the week's shuffle. */
function weekRank(week: number, id: string): number {
	// A string hash whose multiplier moves with the week, so each week deals
	// the goods in a different order. Kept below 2^47, exact in a double.
	const prime = 2_147_483_647;
	const step = 48_271 + (Math.abs(week) % 9973);
	let hash = (Math.abs(week) % prime) + 1;
	for (const letter of id) {
		hash = ((hash + letter.charCodeAt(0)) * step) % prime;
	}
	return hash;
}

/** True for a good with a picture of its own, fit for the front window. */
function hasPicture(good: StoreGood): boolean {
	return good.taunt !== null || Boolean(good.item?.image);
}

/**
 * The goods the front window picks from. Smissmas goods stand in it only while
 * the site wears winter; the rest of the year they stay on their shelf.
 */
export function goodsInSeason(
	goods: readonly StoreGood[],
	theme: SeasonalThemeId | undefined
): readonly StoreGood[] {
	return theme === "winter"
		? goods
		: goods.filter((good) => !good.id.includes("smissmas"));
}

/**
 * This week's front window: `count` goods, the same for everyone all week
 * and different the next. Goods with a picture of their own come first; what
 * the merc owns is left out while anything else stands.
 */
export function featuredGoods(
	goods: readonly StoreGood[],
	week: number,
	count: number,
	owned: Owned = []
): StoreGood[] {
	const has = ownedSet(owned);
	const open = goods.filter((good) => !ownsGood(good, has));
	const pool = open.length > 0 ? open : goods;
	return [...pool]
		.sort(
			(a, b) =>
				Number(hasPicture(b)) - Number(hasPicture(a)) ||
				weekRank(week, a.id) - weekRank(week, b.id) ||
				a.order - b.order
		)
		.slice(0, Math.max(0, count));
}
