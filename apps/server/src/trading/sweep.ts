import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "../services/database";
import { driveTrade } from "./drive-trade";
import { expireLive } from "./live-write";
import { expireOffer } from "./offers";
import { finishReversal } from "./reversal";
import {
	type StoredTrade,
	TRADE_HISTORY,
	TRADES,
	tradesOf,
} from "./trade-model";

// Goes on with whatever a stopped request left: swaps between two steps,
// reversals that were started, and trades whose time is up. It runs every
// minute even while trading is off, so nothing stays on its way when the
// switch is turned.

const ROUND_EVERY = "1 minute";
const ROUND_MAX = 200;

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
		database.run((db) => sweepTrades(db, new Date()))
	).pipe(
		Effect.tap((failed) =>
			failed > 0
				? Effect.logWarning(`${failed} trades could not be finished`)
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
			await trades.createIndex({ a: 1, kind: 1, createdAt: -1 });
			await trades.createIndex({ status: 1, expiresAt: 1 });
			await trades.createIndex({ createdAt: -1 });
			await trades.createIndex({ "reversal.state": 1 }, { sparse: true });
			await db.collection(TRADE_HISTORY).createIndex({ steamId: 1, at: -1 });
			return "";
		})
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the trade indexes")
			),
			Effect.orElseSucceed(() => "")
		);
});
