import { type CosmeticItem, cosmeticItem } from "@renown/game-data";

import type { StoredLedgerEntry, StoredWallet } from "../bar-store";
import type { StoredBackpack } from "../head-backpack-store";
import {
	barsOf,
	db,
	type Holdings,
	type Side,
	steamIdOf,
	tradeOf,
} from "./trading-stage";

// Whether a merc of the trading try has exactly what they should, and every
// book agrees: the wallet, the bar ledger, the backpack and the history.

const { dropClosedHolds } = await import("../trading/wallet-trades");
const { TRADE_HISTORY } = await import("../trading/trade-model");

/** Fields in one order, so two holdings compare as text. */
function lineOf({ bars, heads, items }: Holdings): string {
	const kinds = Object.entries(heads)
		.filter(([, count]) => count > 0)
		.sort(([one], [two]) => one.localeCompare(two))
		.map(([id, count]) => `${count} ${id}`);
	return [`${bars} bars`, ...kinds, ...[...items].sort()].join(", ");
}

/** The holdings with one more thing from the Store. */
export function plus(has: Holdings, item: CosmeticItem): Holdings {
	return {
		...has,
		bars: has.bars - barsOf(item),
		items: [...has.items, item.id],
	};
}

const ledgerOf = (steamId: string) =>
	db
		.collection<StoredLedgerEntry>("renown_bar_ledger")
		.find({ steamId })
		.toArray();

/** How often a merc paid for an item. */
export async function timesPaid(
	pair: number,
	side: Side,
	{ id }: CosmeticItem
): Promise<number> {
	const entries = await ledgerOf(steamIdOf(pair, side));
	return entries.filter(
		({ applied, key }) =>
			applied && (key === `buy:${id}` || key.startsWith(`buy:${id}:`))
	).length;
}

/** What is wrong with one merc, in words. */
export async function wrongWith(
	pair: number,
	side: Side,
	should: Holdings
): Promise<string[]> {
	const steamId = steamIdOf(pair, side);
	await dropClosedHolds(db, steamId, new Date());
	const [wallet, pack, ledger] = await Promise.all([
		db.collection<StoredWallet>("renown_cosmetics").findOne({ _id: steamId }),
		db
			.collection<StoredBackpack>("renown_head_backpacks")
			.findOne({ _id: steamId }),
		ledgerOf(steamId),
	]);
	const wrong: string[] = [];
	const has = lineOf({
		bars: wallet?.bars ?? 0,
		heads: Object.fromEntries(
			(pack?.stacks ?? []).map(({ count, headId }) => [headId, count])
		),
		// A title that playing earned is no part of a purchase or a swap.
		items: (wallet?.owned ?? []).filter(
			(id) => cosmeticItem(id)?.source.kind !== "earned"
		),
	});
	if (has !== lineOf(should)) {
		wrong.push(`has ${has}, not ${lineOf(should)}`);
	}
	const byLedger = ledger
		.filter((entry) => entry.applied)
		.reduce((sum, entry) => sum + entry.amount, 0);
	if (byLedger !== wallet?.bars) {
		wrong.push(`the ledger says ${byLedger} bars, not ${wallet?.bars}`);
	}
	if (wallet?.moving?.length) {
		wrong.push(`still on the way: ${wallet.moving.join(", ")}`);
	}
	return wrong.map((line) => `pair ${pair} ${side}: ${line}`);
}

/** What is wrong with a finished trade and its two mercs. */
export async function wrongWithTrade(
	pair: number,
	status: "accepted" | "open",
	should: Record<Side, Holdings>,
	from: Side = "a"
): Promise<string[]> {
	const trade = await tradeOf(pair, from);
	const wrong = [
		...(await wrongWith(pair, "a", should.a)),
		...(await wrongWith(pair, "b", should.b)),
	];
	if (trade.status !== status) {
		wrong.push(`pair ${pair}: the trade is ${trade.status}, not ${status}`);
	}
	const lines = await db
		.collection(TRADE_HISTORY)
		.countDocuments({ tradeId: trade._id });
	if (lines !== (status === "accepted" ? 2 : 0)) {
		wrong.push(`pair ${pair}: ${lines} lines of history`);
	}
	if (status === "accepted") {
		const wallets = await db
			.collection<StoredWallet>("renown_cosmetics")
			.find({ _id: { $in: [trade.a, trade.b] } })
			.toArray();
		if (wallets.some((wallet) => wallet.holds?.length)) {
			wrong.push(`pair ${pair}: something is still held`);
		}
	}
	return wrong;
}
