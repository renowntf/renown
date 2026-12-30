import type { Db } from "mongodb";

import { BAR_LEDGER, type StoredLedgerEntry } from "../bar-store";
import { insertOnce } from "../lib/mongo-once";
import { notifyDb } from "../notification-store";
import { namesOf, problemWords, type TradeNames } from "./names";
import { pauseAfter, safeCollection } from "./safe-db";
import { giveSide, takeSide, undoSide } from "./swap-steps";
import {
	closing,
	givesOf,
	keptUntil,
	otherSide,
	type StoredTrade,
	type StoredTradeHistory,
	totalsOf,
	TRADE_HISTORY,
	type TradePhase,
	type TradeProblem,
	tradesOf,
} from "./trade-model";

// Makes a swap both mercs agreed to, all or nothing. The live database has
// no transactions, so the trade document says how far it is (`phase`), and
// every step can be made again (swap-steps.ts):
//
//   take   take what a gives, then what b gives. All there: `give`. Something
//          missing: `undo`.
//   give   hand each side what the other gave, write the bar ledger and the
//          history of both. Then `done`.
//   undo   hand each side its own things back. Then `done`, as failed.
//
// A swap is past the point of no return only at `give`: until then nobody
// got anything. A request that dies at any point leaves the phase, and the
// next reader, the next call or the sweep goes on from there. Two of them at
// once make the same steps, and each step happens once.

/** Three phases need four rounds. */
const ROUNDS = 12;
export const TRADE_LINK = "/items#trade";

async function movePhase(
	db: Db,
	trade: StoredTrade,
	from: TradePhase,
	to: TradePhase,
	fields: Partial<StoredTrade>
): Promise<void> {
	await tradesOf(db).updateOne(
		{ _id: trade._id, phase: from },
		{ $inc: { rev: 1 }, $set: { ...fields, phase: to } }
	);
}

/** The bar ledger and the history of both mercs. Safe to repeat. */
async function writeRecords(
	db: Db,
	trade: StoredTrade,
	names: TradeNames
): Promise<void> {
	const at = trade.settlingAt ?? trade.createdAt;
	const reversal = trade.kind === "reversal";
	const ledger = safeCollection<StoredLedgerEntry>(db, BAR_LEDGER);
	const history = safeCollection<StoredTradeHistory>(db, TRADE_HISTORY);
	for (const side of ["a", "b"] as const) {
		const steamId = trade[side];
		const other = otherSide(side);
		const gave = givesOf(trade, side);
		const got = givesOf(trade, other);
		const moves = [
			["out", -totalsOf(gave).bars],
			["in", totalsOf(got).bars],
		] as const;
		for (const [way, amount] of moves) {
			if (amount === 0) {
				continue;
			}
			const key = `trade:${trade._id}:${way}`;
			await insertOnce(ledger, `${steamId}:${key}`, {
				amount,
				applied: true,
				at,
				key,
				reason: reversal
					? `Trade with ${names[other]} taken back`
					: `Trade with ${names[other]}`,
				steamId,
			});
		}
		await insertOnce(history, `${trade._id}:${steamId}`, {
			at,
			gave,
			got,
			keepUntil: keptUntil(at),
			partner: trade[other],
			partnerName: names[other],
			reversal,
			steamId,
			tradeId: trade._id,
		});
	}
}

async function tellMercs(
	db: Db,
	trade: StoredTrade,
	names: TradeNames,
	now: Date
): Promise<void> {
	if (trade.kind === "offer") {
		await notifyDb(
			db,
			trade.a,
			{
				body: `${names.b} accepted your trade offer.`,
				data: { offerId: trade._id },
				dedupeKey: `trade_accepted:${trade._id}`,
				kind: "trade_accepted",
				link: TRADE_LINK,
			},
			now
		);
	}
	if (trade.kind === "reversal") {
		for (const side of ["a", "b"] as const) {
			await notifyDb(
				db,
				trade[side],
				{
					body: `Your trade with ${names[otherSide(side)]} was taken back by staff.`,
					data: { tradeId: trade._id },
					dedupeKey: `trade_reversed:${trade._id}`,
					kind: "trade_declined",
					link: TRADE_LINK,
					title: "Trade taken back",
				},
				now
			);
		}
	}
}

/** Goes on with a swap until it is done, from wherever it is. A swap others
 * keep moving at the same time is left to them after a few rounds. */
export async function driveTrade(
	db: Db,
	tradeId: string,
	now: Date
): Promise<StoredTrade | null> {
	for (let round = 0; round < ROUNDS; round++) {
		await pauseAfter(round);
		const trade = await tradesOf(db).findOne({ _id: tradeId });
		if (!trade?.phase || trade.phase === "done") {
			return trade ?? null;
		}
		if (trade.phase === "take") {
			const problem: TradeProblem | null =
				(await takeSide(db, trade, "a", now)) ??
				(await takeSide(db, trade, "b", now));
			await movePhase(db, trade, "take", problem ? "undo" : "give", {
				failure: problem,
			});
			continue;
		}
		const names = await namesOf(db, trade);
		if (trade.phase === "give") {
			await giveSide(db, trade, "a", now);
			await giveSide(db, trade, "b", now);
			await writeRecords(db, trade, names);
			await tellMercs(db, trade, names, now);
			await movePhase(db, trade, "give", "done", {
				...closing(now),
				status: trade.kind === "offer" ? "accepted" : "complete",
			});
			continue;
		}
		await undoSide(db, trade, "a", now);
		await undoSide(db, trade, "b", now);
		await movePhase(db, trade, "undo", "done", {
			...closing(now),
			note: trade.failure
				? `${problemWords(trade.failure, names)} Nothing was traded.`
				: "Nothing was traded.",
			status: "failed",
		});
	}
	throw new Error("A trade could not be finished in one go");
}
