import { randomUUID } from "node:crypto";
import { LIVE_TRADE_IDLE_MINUTES } from "@renown/game-data";
import type { Db } from "mongodb";

import { namesOf } from "./names";
import { pauseAfter } from "./safe-db";
import {
	closing,
	isRefusal,
	refusal,
	sideOf,
	type StoredChatLine,
	type StoredLive,
	type StoredTrade,
	type TradeRefusal,
	tradesOf,
} from "./trade-model";
import { releaseHold } from "./wallet-trades";

// How a live trade is written: every change asks for the revision it read,
// and only the two mercs of the trade can make one.

/** Lines of the counter that are kept. Only the counter writes them. */
const SYSTEM_KEEP = 50;
export const OVER = "That trade is over.";
const WRITE_TRIES = 12;

/** The trade as it is now, and what was refused, if anything. */
export interface LiveAnswer {
	refused: TradeRefusal | null;
	trade: StoredTrade;
}

export type LiveTrade = StoredTrade & { live: StoredLive };

/** When a live trade ends if nobody touches it from now on. */
export const idle = (now: Date) =>
	new Date(now.getTime() + LIVE_TRADE_IDLE_MINUTES * 60_000);

export function line(
	text: string,
	by: string | null,
	now: Date
): StoredChatLine {
	return { at: now, by, id: randomUUID(), text };
}

/** The counter's lines with one more. They never push out what mercs said. */
export function withSystemLine(
	live: Pick<StoredLive, "system">,
	text: string,
	now: Date
): StoredChatLine[] {
	return [...(live.system ?? []), line(text, null, now)].slice(-SYSTEM_KEEP);
}

export function isOver(trade: StoredTrade): boolean {
	return trade.status !== "open" && trade.status !== "waiting";
}

/**
 * Writes a change to a live trade that is still open, or says why not. Null
 * when there is no such trade, or `by` is not one of its two mercs: nobody
 * else can see or touch it. `by` is null for the sweep.
 */
export async function change(
	db: Db,
	by: string | null,
	id: string,
	plan: (
		trade: LiveTrade
	) => Promise<Partial<StoredTrade> | TradeRefusal | null>
): Promise<LiveAnswer | null> {
	for (let attempt = 0; attempt < WRITE_TRIES; attempt++) {
		const trade = await tradesOf(db).findOne({ _id: id });
		if (!trade?.live || (by !== null && !sideOf(trade, by))) {
			return null;
		}
		if (isOver(trade)) {
			return { refused: refusal(OVER), trade };
		}
		const planned = await plan(trade as LiveTrade);
		if (planned === null || isRefusal(planned)) {
			return { refused: planned, trade };
		}
		const written = await tradesOf(db).updateOne(
			{ _id: id, rev: trade.rev },
			{ $inc: { rev: 1 }, $set: planned }
		);
		if (written.modifiedCount === 1) {
			return {
				refused: null,
				trade: { ...trade, ...planned, rev: trade.rev + 1 },
			};
		}
		await pauseAfter(attempt);
	}
	throw new Error("A live trade could not be written");
}

async function release(db: Db, trade: StoredTrade, now: Date): Promise<void> {
	await releaseHold(db, trade.a, trade._id, now);
	await releaseHold(db, trade.b, trade._id, now);
}

/** Closes a live trade nobody confirmed, and frees what lay on the counter. */
export async function close(
	db: Db,
	by: string | null,
	id: string,
	now: Date,
	ending: (trade: StoredTrade) => Pick<StoredTrade, "note" | "status"> | null
): Promise<LiveAnswer | null> {
	const answer = await change(db, by, id, async (trade) => {
		const end = ending(trade);
		return end && { ...end, ...closing(now) };
	});
	if (answer && isOver(answer.trade) && answer.trade.phase === null) {
		await release(db, answer.trade, now);
	}
	return answer;
}

/** Ends a live trade nobody came to or touched in time. */
export async function expireLive(
	db: Db,
	trade: StoredTrade,
	now: Date
): Promise<StoredTrade> {
	const names = await namesOf(db, trade);
	const answer = await close(db, null, trade._id, now, (current) =>
		current.expiresAt.getTime() <= now.getTime()
			? {
					note:
						current.status === "waiting"
							? `${names.b} did not come to the counter.`
							: "Nobody touched the trade for a while. Nothing was traded.",
					status: "expired",
				}
			: null
	);
	return answer?.trade ?? trade;
}
