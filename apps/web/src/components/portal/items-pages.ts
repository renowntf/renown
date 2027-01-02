// The pages of Items and which of them show. Trading moves items between
// accounts and has no API route yet (security-owned), so its tab, its page
// and the /items#trade link show only once the API answers the trade board
// (R-04, audit of 7 Dec 2026). Until then a link to it opens the backpack.

export type ItemsPage = "backpack" | "book" | "gifts" | "trade";

/** What decides the pages: whether the API has a trade board. */
export interface ItemsPagesInput {
	trading: boolean;
}

/** The pages on the Items tab bar, in their order. */
export function itemsPages({ trading }: ItemsPagesInput): ItemsPage[] {
	return trading
		? ["backpack", "book", "trade", "gifts"]
		: ["backpack", "book", "gifts"];
}

/** The page on screen: the one asked for while it shows, else the backpack. */
export function shownItemsPage(
	page: ItemsPage,
	pages: readonly ItemsPage[]
): ItemsPage {
	return pages.includes(page) ? page : "backpack";
}

/** What signing in is for, on each page. */
export const AUTH_WORDS: Readonly<Record<ItemsPage, string>> = {
	backpack: "open your backpack",
	book: "fill your Collector's Book",
	gifts: "put your birthday on file",
	trade: "trade with other mercs",
};
