import { parseTradeGoods } from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { driveTrade } from "./drive-trade";
import { namesOf } from "./names";
import {
	givesOf,
	keptUntil,
	otherSide,
	refusal,
	type StoredReversal,
	type StoredTrade,
	type StoredTradeHistory,
	termsHash,
	TRADE_HISTORY,
	type TradeRefusal,
	tradesOf,
} from "./trade-model";

// Staff taking a trade back. It is a swap of its own the other way round,
// made in the same steps as any other (drive-trade.ts), so it goes through
// whole or not at all, and never takes what is not there: spent bars and
// cashed in heads stop it. Each try has a number and its own swap; one that
// went through is the last. The trade keeps who did it and why.

async function tradedOn(db: Db, trade: StoredTrade): Promise<string | null> {
	const names = await namesOf(db, trade);
	const at = trade.settlingAt ?? trade.createdAt;
	for (const side of ["a", "b"] as const) {
		const items = givesOf(trade, otherSide(side)).filter(
			(stack) => parseTradeGoods(stack.itemId)?.kind === "item"
		);
		if (items.length === 0) {
			continue;
		}
		const later = await db
			.collection<StoredTradeHistory>(TRADE_HISTORY)
			.find({ at: { $gt: at }, steamId: trade[side] })
			.toArray();
		const gone = new Set(
			later.flatMap((row) => row.gave.map((stack) => stack.itemId))
		);
		for (const { itemId } of items) {
			const goods = parseTradeGoods(itemId);
			if (gone.has(itemId) && goods?.kind === "item") {
				return `${names[side]} traded ${goods.item.name} on. Nothing was taken back.`;
			}
		}
	}
	return null;
}

/** Makes the swap back and writes how it went. Safe to make again. */
export async function finishReversal(
	db: Db,
	trade: StoredTrade & { reversal: StoredReversal },
	now: Date
): Promise<StoredTrade | null> {
	const { reversal } = trade;
	const id = `${trade._id}-r${reversal.n}`;
	const terms = {
		a: trade.a,
		aGives: trade.bGives,
		b: trade.b,
		bGives: trade.aGives,
	};
	await insertOnce(tradesOf(db), id, {
		...terms,
		closedAt: null,
		counterOf: null,
		counteredBy: null,
		createdAt: reversal.at,
		expiresAt: reversal.at,
		failure: null,
		hash: termsHash(terms),
		kind: "reversal",
		limits: null,
		live: null,
		members: trade.members,
		message: "",
		note: null,
		number: 0,
		phase: "take",
		rev: 1,
		reversal: null,
		reverses: trade._id,
		settlingAt: reversal.at,
		status: "settling",
	});
	const back = await driveTrade(db, id, now);
	const done = back?.status === "complete";
	await tradesOf(db).updateOne(
		{ _id: trade._id, "reversal.n": reversal.n, "reversal.state": "running" },
		{
			$inc: { rev: 1 },
			$set: {
				reversal: {
					...reversal,
					failure: done
						? null
						: (back?.note ?? "The swap back did not go through."),
					state: done ? "done" : "failed",
				},
			},
		}
	);
	return (await tradesOf(db).findOne({ _id: trade._id })) ?? null;
}

/** Takes a finished trade back. One that is back already stays as it is. */
export async function reverseTrade(
	db: Db,
	id: string,
	{ by, reason }: { by: { id: string; name: string }; reason: string },
	now: Date
): Promise<StoredTrade | TradeRefusal | null> {
	const trade = await tradesOf(db).findOne({ _id: id });
	if (!trade) {
		return null;
	}
	if (
		trade.kind === "reversal" ||
		!(trade.status === "accepted" || trade.status === "complete")
	) {
		return refusal("Only a trade that went through can be taken back.");
	}
	let current: StoredTrade | null = trade;
	if (trade.reversal === null || trade.reversal.state === "failed") {
		const gone = await tradedOn(db, trade);
		if (gone) {
			return refusal(gone);
		}
		// Two of the staff at once: one of them writes the try, both finish it.
		await tradesOf(db).updateOne(
			{ _id: id, rev: trade.rev },
			{
				$inc: { rev: 1 },
				$set: {
					keepUntil: keptUntil(now),
					reversal: {
						at: now,
						by: { id: by.id, name: by.name },
						failure: null,
						n: (trade.reversal?.n ?? 0) + 1,
						reason,
						state: "running",
					},
				},
			}
		);
		current = await tradesOf(db).findOne({ _id: id });
	}
	if (current?.reversal?.state === "running") {
		current = await finishReversal(
			db,
			{ ...current, reversal: current.reversal },
			now
		);
	}
	return current?.reversal?.state === "failed"
		? refusal(current.reversal.failure ?? "The swap back did not go through.")
		: current;
}
