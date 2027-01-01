// An order at the Mann Co. Store: each good bought in turn, and where the
// merc reads what came of it. No markup.

import { Store } from "@/lib/shared-store";

import { refusedWords } from "../cosmetics/me-words";
import type { BuyAnswer } from "../cosmetics/my-cosmetics";
import type { StoreGood } from "./store-goods";

/** What came of each good of an order. */
export interface Order {
	bought: readonly StoreGood[];
	/** Why a good was refused, by its id, when the API said it. */
	reasons: ReadonlyMap<string, string>;
	refused: readonly StoreGood[];
	unsure: readonly StoreGood[];
}

/** An order on its way, as the cart stood when Checkout was pressed. */
export interface Paying {
	goods: readonly StoreGood[];
	purse: number;
	/** Whose order it is (`walletSession`). */
	session: number;
}

/**
 * The order being paid, kept outside the cart's sheet: a cart that is closed
 * and opened again meanwhile still shows it, without Remove and Pay.
 */
export const payingOrder = new Store<Paying | null>(null);

/** Names in a toast, before it only counts. */
const MOST_NAMES = 3;

/**
 * Buys the goods one at a time: each buy is checked against the bars left. A
 * good taken out of the cart before its turn (`still`) is not bought.
 * Null when the merc signed out meanwhile: the rest is not bought from the
 * wallet of whoever signs in next, and the order is none of their business.
 */
export async function placeOrder(
	picked: readonly StoreGood[],
	buy: (itemId: string) => Promise<BuyAnswer>,
	session: () => number,
	still: (good: StoreGood) => boolean
): Promise<Order | null> {
	const mine = session();
	const reasons = new Map<string, string>();
	const order = {
		bought: [] as StoreGood[],
		reasons,
		refused: [] as StoreGood[],
		unsure: [] as StoreGood[],
	};
	for (const good of picked) {
		if (!still(good)) {
			continue;
		}
		const answer = await buy(good.id);
		if (typeof answer === "string") {
			order[answer].push(good);
		} else {
			order.refused.push(good);
			if (answer.refused) {
				reasons.set(good.id, answer.refused);
			}
		}
		if (session() !== mine) {
			return null;
		}
	}
	return order;
}

/** Refused goods by the reason the API gave, each reason once; null for the
 * goods it gave none for. */
export function byReason(
	goods: readonly StoreGood[],
	reasons: Order["reasons"]
): [string | null, StoreGood[]][] {
	const groups = new Map<string | null, StoreGood[]>();
	for (const good of goods) {
		const reason = reasons.get(good.id) ?? null;
		const group = groups.get(reason);
		if (group) {
			group.push(good);
		} else {
			groups.set(reason, [good]);
		}
	}
	return [...groups];
}

function namesOf(goods: readonly StoreGood[]): string {
	return goods.length > MOST_NAMES
		? `${goods.length} items`
		: goods.map((good) => good.name).join(", ");
}

/** What a merc who left the cart must still hear, or null when all was sold. */
export function orderNews({ reasons, refused, unsure }: Order): string | null {
	const news = byReason(refused, reasons).map(
		([reason, goods]) =>
			`${refusedWords(`your order for ${namesOf(goods)}`, reason)} No bars were spent on it.`
	);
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
