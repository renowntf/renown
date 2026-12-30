import { CHAT_REPORT_REASONS, TRADE_REPORT_NOTE_MAX } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	route,
} from "../http";
import { Database } from "../services/database";
import { blockMerc } from "../trading/block-merc";
import { isOnRenown } from "../trading/offers";
import { saveHidesGoods } from "../trading/trade-choices";
import { isRefusal } from "../trading/trade-model";
import { reportTrade } from "../trading/trade-reports";
import { PRIVATE } from "./portal-headers";
import {
	refuseTrade,
	requireTradeChange,
	TRADES_UNAVAILABLE,
} from "./trades-gate";

// What a merc decides about others in trading. None of it waits after a new
// sign-in: it only ever closes something.
//
//   POST /api/renown/trades/blocks   { id, blocked } -> { ok }
//   POST /api/renown/trades/choices  { hidesGoods } -> { ok }
//   POST /api/renown/trades/reports  { id, reason, note? } -> { ok }

const blockSchema = z.object({
	blocked: z.boolean(),
	id: z.string().regex(/^\d{17}$/),
});
const choicesSchema = z.object({ hidesGoods: z.boolean() });
const reportSchema = z.object({
	id: z.string().min(1).max(64),
	note: z
		.string()
		.max(TRADE_REPORT_NOTE_MAX * 4)
		.optional(),
	reason: z.enum(CHAT_REPORT_REASONS),
});

export function registerTradeChoiceRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/trades/blocks",
		route(
			Effect.fn("POST /api/renown/trades/blocks")(function* (c) {
				const steamId = yield* requireTradeChange(c);
				const { blocked, id } = yield* decode(
					blockSchema,
					yield* jsonBody(c),
					400,
					"Say who to block"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run(async (db) =>
						blocked && !(await isOnRenown(db, id))
							? "unknown"
							: await blockMerc(db, steamId, id, blocked, now)
					)
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (result === "unknown") {
					return yield* refuse(409, "That merc is not on Renown.", PRIVATE);
				}
				if (result) {
					return yield* refuseTrade(result);
				}
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/trades/choices",
		route(
			Effect.fn("POST /api/renown/trades/choices")(function* (c) {
				const steamId = yield* requireTradeChange(c);
				const { hidesGoods } = yield* decode(
					choicesSchema,
					yield* jsonBody(c),
					400,
					"Say whether your backpack is private"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				yield* database
					.run((db) => saveHidesGoods(db, steamId, hidesGoods, now))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/trades/reports",
		route(
			Effect.fn("POST /api/renown/trades/reports")(function* (c) {
				const steamId = yield* requireTradeChange(c);
				const { id, note, reason } = yield* decode(
					reportSchema,
					yield* jsonBody(c),
					400,
					"Say what is wrong"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) =>
						reportTrade(db, steamId, { id, note: note ?? "", reason }, now)
					)
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (result === null) {
					return yield* refuse(404, "No such trade", PRIVATE);
				}
				if (isRefusal(result)) {
					return yield* refuseTrade(result);
				}
				return c.json({ ok: true }, 200, PRIVATE);
			})
		)
	);
}
