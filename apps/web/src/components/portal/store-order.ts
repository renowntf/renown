// An order at the Mann Co. Store: each good bought in turn, and where the
// merc reads what came of it. No markup.

import type { BuyAnswer } from "../cosmetics/my-cosmetics";
import type { StoreGood } from "./store-goods";

/** What came of each good of an order. */
export type Order = Readonly<Record<BuyAnswer, readonly StoreGood[]>>;

/** Names in a toast, before it only counts. */
const MOST_NAMES = 3;

/**
 * Buys the goods one at a time: each buy is checked against the bars left.
 * Null when the merc signed out meanwhile: the rest is not bought from the
 * wallet of whoever signs in next, and the order is none of their business.
 */
export async function placeOrder(
	picked: readonly StoreGood[],
	buy: (itemId: string) => Promise<BuyAnswer>,
	session: () => number
): Promise<Order | null> {
	const mine = session();
	const order: Record<BuyAnswer, StoreGood[]> = {
		bought: [],
		refused: [],
		unsure: [],
	};
	for (const good of picked) {
		order[await buy(good.id)].push(good);
		if (session() !== mine) {
			return null;
		}
	}
	return order;
}

function namesOf(goods: readonly StoreGood[]): string {
	return goods.length > MOST_NAMES
		? `${goods.length} items`
		: goods.map((good) => good.name).join(", ");
}

/** What a merc who left the cart must still hear, or null when all was sold. */
export function orderNews({ refused, unsure }: Order): string | null {
	const news: string[] = [];
	if (refused.length > 0) {
		news.push(
			`Mann Co. could not complete your order for ${namesOf(refused)}. No bars were spent on it.`
		);
	}
	if (unsure.length > 0) {
		news.push(
			`Mann Co.'s answer about ${namesOf(unsure)} got lost. Look in your cart: trying again never charges you twice.`
		);
	}
	return news.length > 0 ? news.join(" ") : null;
}

/** Shows the order on its sheet, or tells the news when the sheet is closed. */
export function reportOrder(
	order: Order,
	{
		away,
		show,
		tell,
	}: {
		away: boolean;
		show: (order: Order) => void;
		tell: (news: string) => void;
	}
): void {
	if (!away) {
		show(order);
		return;
	}
	const news = orderNews(order);
	if (news) {
		tell(news);
	}
}
