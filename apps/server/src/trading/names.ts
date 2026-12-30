import {
	cosmeticItem,
	parseTradeGoods,
	tradeStackWords,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { userName, userOfSteamId } from "../staff-users";
import type { StoredTrade, TradeProblem, TradeSide } from "./trade-model";

// The words of trades: who is who, and why something cannot go through.

/** A merc's name as other mercs see it. */
export async function traderName(db: Db, steamId: string): Promise<string> {
	const user = await userOfSteamId(db, steamId);
	return (user && userName(user)) || `Merc ${steamId.slice(-6)}`;
}

export type TradeNames = Record<TradeSide, string>;

export async function namesOf(
	db: Db,
	trade: Pick<StoredTrade, "a" | "b">
): Promise<TradeNames> {
	const [a, b] = await Promise.all([
		traderName(db, trade.a),
		traderName(db, trade.b),
	]);
	return { a, b };
}

/** What a problem is about, by name: "Towering Pillar of Hats". */
function goodsName(itemId: string | null): string {
	const goods = itemId ? parseTradeGoods(itemId) : null;
	if (!(goods && itemId)) {
		return "that item";
	}
	return goods.kind === "item"
		? (cosmeticItem(goods.item.id)?.name ?? "that item")
		: tradeStackWords({ count: 2, itemId }).replace(/^2 /, "");
}

/** A problem in words, naming both mercs, for either of them to read. The
 * merc who reads it can be "You". */
export function problemWords(problem: TradeProblem, names: TradeNames): string {
	const who = names[problem.side];
	const what = goodsName(problem.itemId);
	const you = who === "You";
	const has = you ? "You have" : `${who} has`;
	const can = you ? "you can" : "they can";
	switch (problem.code) {
		case "busy":
			return `${has} another trade with ${what} going through. Try again in a moment.`;
		case "daily-bars":
			return `${has} traded all the bars ${can} for today.`;
		case "daily-bars-in":
			return `${has} got all the bars ${can} for today.`;
		case "daily-trades":
			return `${has} made all the trades ${can} for today.`;
		case "full":
			return `${has} no room for that many ${what}.`;
		case "gave-much":
			return `${has} given a lot away today. Send this as an offer: it can be accepted after a wait.`;
		case "not-tradable":
			return `${what.charAt(0).toUpperCase()}${what.slice(1)} cannot be traded.`;
		case "open-offers":
			return `${has} too many open offers. Take one back first.`;
		case "owned":
			return `${you ? "You already have" : `${who} already has`} ${what}.`;
		case "too-many":
			return "That is too much for one trade.";
		default:
			return `${you ? "You do" : `${who} does`} not have ${what} free to trade.`;
	}
}
