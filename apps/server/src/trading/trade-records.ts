import type { Db } from "mongodb";

import { BAR_LEDGER, type StoredLedgerEntry } from "../bar-store";
import {
	refusal,
	type StoredTrade,
	type StoredTradeHistory,
	TRADE_CHOICES,
	TRADE_HISTORY,
	TRADE_REPORTS,
	TRADE_SEEN,
	type TradeRefusal,
	tradesOf,
} from "./trade-model";

// How long trade records stay, and one merc's records in a copy or a removal
// of their data. Closed trades and history rows delete themselves
// (`keepUntil`); this clears what mercs wrote well before that.

const ROUND_MAX = 200;
const EPOCH = new Date(0);

/** Clears the words of trades that closed long enough ago. */
export async function clearOldWords(db: Db, now: Date): Promise<number> {
	const due = await tradesOf(db)
		.find({ wordsUntil: { $gt: EPOCH, $lte: now } })
		.limit(ROUND_MAX)
		.toArray();
	for (const trade of due) {
		await tradesOf(db).updateOne(
			{ _id: trade._id, rev: trade.rev },
			{
				$set: {
					...withoutWords(trade, () => true),
					wordsUntil: null,
				},
			}
		);
	}
	return due.length;
}

/** The message and chat fields without what the mercs `gone` names wrote. */
function withoutWords(
	trade: StoredTrade,
	gone: (steamId: string) => boolean
): Pick<StoredTrade, "live" | "message"> {
	return {
		live: trade.live && {
			...trade.live,
			chat: trade.live.chat.filter((said) => !(said.by && gone(said.by))),
			system: [],
		},
		message: gone(trade.a) ? "" : trade.message,
	};
}

/** Everything the trades keep about one merc. The other merc's words are
 * left out: they are that merc's. */
export async function tradeRecordsOf(db: Db, steamId: string) {
	const [trades, history, choices, seen, reports] = await Promise.all([
		tradesOf(db).find({ members: steamId }).toArray(),
		db
			.collection<StoredTradeHistory>(TRADE_HISTORY)
			.find({ steamId })
			.toArray(),
		db.collection<{ _id: string }>(TRADE_CHOICES).findOne({ _id: steamId }),
		db.collection<{ _id: string }>(TRADE_SEEN).findOne({ _id: steamId }),
		db.collection(TRADE_REPORTS).find({ by: steamId }).toArray(),
	]);
	return {
		choices: choices ?? null,
		history,
		reports: reports.map(({ at, note, reason, tradeId }) => ({
			at,
			note,
			reason,
			tradeId,
		})),
		seen: seen ?? null,
		trades: trades.map((trade) => ({
			...trade,
			...withoutWords(trade, (id) => id !== steamId),
		})),
	};
}

/**
 * Removes what the trades keep about one merc. The trades themselves stay
 * until their end date, because they are the other merc's as well: without
 * this merc's words, and with their name taken off the other's history and
 * bar ledger. A merc with a trade that still runs has to end it first.
 */
export async function removeTradeRecords(
	db: Db,
	steamId: string
): Promise<TradeRefusal | null> {
	const trades = await tradesOf(db).find({ members: steamId }).toArray();
	if (
		trades.some(
			(trade) =>
				trade.closedAt === null || trade.reversal?.state === "running"
		)
	) {
		return refusal("A trade of this merc still runs. End it first.");
	}
	const ledger = db.collection<StoredLedgerEntry>(BAR_LEDGER);
	for (const trade of trades) {
		await tradesOf(db).updateOne(
			{ _id: trade._id },
			{ $set: withoutWords(trade, (id) => id === steamId) }
		);
		const other = trade.a === steamId ? trade.b : trade.a;
		for (const way of ["out", "in"]) {
			await ledger.updateOne(
				{ _id: `${other}:trade:${trade._id}:${way}` },
				{
					$set: {
						reason:
							trade.kind === "reversal"
								? "Trade with a merc taken back"
								: "Trade with a merc",
					},
				}
			);
		}
	}
	const history = db.collection<StoredTradeHistory>(TRADE_HISTORY);
	for (const row of await history.find({ partner: steamId }).toArray()) {
		await history.updateOne(
			{ _id: row._id },
			{ $set: { partnerName: "A merc" } }
		);
	}
	await history.deleteMany({ steamId });
	await db
		.collection<{ _id: string }>(TRADE_CHOICES)
		.deleteOne({ _id: steamId });
	await db.collection<{ _id: string }>(TRADE_SEEN).deleteOne({ _id: steamId });
	await db.collection(TRADE_REPORTS).deleteMany({ by: steamId });
	return null;
}
