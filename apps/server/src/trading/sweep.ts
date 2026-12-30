import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "../services/database";
import { driveTrade } from "./drive-trade";
import { expireLive } from "./live-write";
import { expireOffer } from "./offers";
import { finishReversal } from "./reversal";
import { alertStuckTrades, stuckTrades } from "./stuck-trades";
import {
	type StoredTrade,
	TRADE_COUNTS,
	TRADE_HISTORY,
	TRADE_REPORTS,
	TRADE_SEEN,
	TRADE_VIEWS,
	TRADES,
	tradesOf,
} from "./trade-model";
import { clearOldWords } from "./trade-records";

// Goes on with whatever a stopped request left: swaps between two steps,
// reversals that were started, and trades whose time is up. It runs every
// minute even while trading is off, so nothing stays on its way when the
// switch is turned.

const ROUND_EVERY = "1 minute";
const ROUND_MAX = 200;
/** A merc who was not at the trading post for 90 days is forgotten there. */
const SEEN_KEEP_SECONDS = 90 * 86_400;

/** One round. Answers how many trades it could not finish. */
export async function sweepTrades(db: Db, now: Date): Promise<number> {
	const trades = tradesOf(db);
	const [settling, running, late] = await Promise.all([
		trades.find({ status: "settling" }).limit(ROUND_MAX).toArray(),
		trades.find({ "reversal.state": "running" }).limit(ROUND_MAX).toArray(),
		trades
			.find({
				expiresAt: { $lte: now },
				status: { $in: ["open", "waiting"] },
			})
			.limit(ROUND_MAX)
			.toArray(),
	]);
	const finish = async (trade: StoredTrade): Promise<unknown> => {
		if (trade.reversal?.state === "running") {
			return await finishReversal(
				db,
				{ ...trade, reversal: trade.reversal },
				now
			);
		}
		if (trade.status === "settling") {
			return await driveTrade(db, trade._id, now);
		}
		return trade.kind === "live"
			? await expireLive(db, trade, now)
			: await expireOffer(db, trade, now);
	};
	let failed = 0;
	for (const trade of [...settling, ...running, ...late]) {
		try {
			await finish(trade);
		} catch {
			// The next round tries this one again; the rest go on.
			failed += 1;
		}
	}
	return failed;
}

/** The rounds that finish and expire trades, forked at start. */
export const tradeRounds = Effect.forever(
	Database.use((database) =>
		database.run(async (db) => {
			const now = new Date();
			const failed = await sweepTrades(db, now);
			const stuck = await stuckTrades(db, now);
			await alertStuckTrades(db, stuck, now);
			await clearOldWords(db, now);
			return { failed, stuck };
		})
	).pipe(
		Effect.tap(({ failed, stuck }) =>
			failed > 0 || stuck.length > 0
				? Effect.logWarning(
						`${failed} trades could not be finished in this round. Longer than five minutes: ${stuck.join(", ") || "none"}`
					)
				: Effect.void
		),
		Effect.catchCause((cause) =>
			Effect.logWarning("The trades round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);

export const ensureTradeIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run(async (db) => {
			const trades = db.collection(TRADES);
			await trades.createIndex({ members: 1, kind: 1, createdAt: -1 });
			await trades.createIndex({ members: 1, kind: 1, closedAt: -1 });
			await trades.createIndex({ a: 1, kind: 1, createdAt: -1 });
			await trades.createIndex({ status: 1, expiresAt: 1 });
			await trades.createIndex({ createdAt: -1 });
			await trades.createIndex({ "reversal.state": 1 }, { sparse: true });
			await trades.createIndex({ wordsUntil: 1 }, { sparse: true });
			const history = db.collection(TRADE_HISTORY);
			await history.createIndex({ steamId: 1, at: -1 });
			await history.createIndex({ partner: 1 });
			const seen = db.collection(TRADE_SEEN);
			await seen.createIndex({ name: 1 });
			await db.collection(TRADE_REPORTS).createIndex({ status: 1, at: -1 });
			// Rows that end by themselves.
			await seen.createIndex(
				{ at: 1 },
				{ expireAfterSeconds: SEEN_KEEP_SECONDS }
			);
			for (const name of [
				TRADES,
				TRADE_COUNTS,
				TRADE_HISTORY,
				TRADE_REPORTS,
				TRADE_VIEWS,
			]) {
				await db
					.collection(name)
					.createIndex({ keepUntil: 1 }, { expireAfterSeconds: 0 });
			}
			return "";
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the trade indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
