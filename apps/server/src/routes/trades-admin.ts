import {
	TRADE_REVERSAL_REASON_MAX,
	TRADE_RULE_LIMITS,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import { requireAdmin, requireArea } from "../admin-access";
import {
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	requireJson,
	route,
} from "../http";
import { Database } from "../services/database";
import { adminTradeAnswer, adminTrades } from "../trading/admin-trades";
import { reverseTrade } from "../trading/reversal";
import { saveTradeRules } from "../trading/rules-store";
import { isRefusal } from "../trading/trade-model";
import { PRIVATE } from "./portal-headers";
import { requireOwnSite } from "./queue";
import {
	refuseTrade,
	requireTradingOpen,
	requireWallets,
	TRADES_UNAVAILABLE,
} from "./trades-gate";

// The control room's Trades page. Admins and mods can look; only an admin
// sets the rules, and only an admin who just passed the second step takes a
// trade back. For staff too, 404 while RENOWN_TRADING is off.
//
//   GET  /api/renown/admin/trades?merc=<steam id>  { rules, trades }
//   POST /api/renown/admin/trades/rules            TradeRules -> { rules }
//   POST /api/renown/admin/trades/:id/reverse      { reason } -> { trade }

const STEAM_ID = /^\d{17}$/;

const rulesSchema = z.object({
	bars: z.boolean(),
	blockedItems: z
		.array(z.string().max(120))
		.max(TRADE_RULE_LIMITS.blockedItems),
	dailyBars: z.number().int().min(0).max(TRADE_RULE_LIMITS.dailyBars),
	dailyTrades: z.number().int().min(0).max(TRADE_RULE_LIMITS.dailyTrades),
	heads: z.boolean(),
	items: z.boolean(),
	missions: z.number().int().min(0).max(TRADE_RULE_LIMITS.missions),
});
const reverseSchema = z.object({
	reason: z.string().trim().min(3).max(TRADE_REVERSAL_REASON_MAX),
});

export function registerTradeAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/trades",
		route(
			Effect.fn("GET /api/renown/admin/trades")(function* (c) {
				yield* requireArea(c, "players");
				yield* requireTradingOpen();
				const merc = c.req.query("merc")?.trim() || null;
				if (merc && !STEAM_ID.test(merc)) {
					return yield* refuse(400, "Not a Steam id", PRIVATE);
				}
				const database = yield* Database;
				const answer = yield* database
					.run((db) => adminTrades(db, merc))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/trades/rules",
		route(
			Effect.fn("POST /api/renown/admin/trades/rules")(function* (c) {
				const by = yield* requireAdmin(c);
				yield* requireTradingOpen();
				yield* requireOwnSite(c, "Trades are set on Renown only");
				yield* requireJson(c, "Trade rules take JSON");
				const rules = yield* decode(
					rulesSchema,
					yield* jsonBody(c),
					400,
					"Not trade rules"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) => saveTradeRules(db, rules, by, now))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json({ rules: saved }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/trades/:id/reverse",
		route(
			Effect.fn("POST /api/renown/admin/trades/:id/reverse")(function* (c) {
				const by = yield* requireAdmin(c, "critical");
				yield* requireTradingOpen();
				yield* requireOwnSite(c, "Trades are set on Renown only");
				yield* requireJson(c, "Taking a trade back takes JSON");
				const { reason } = yield* decode(
					reverseSchema,
					yield* jsonBody(c),
					400,
					"Say why you take this trade back"
				);
				yield* requireWallets();
				const id = c.req.param("id") ?? "";
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run(async (db) => {
						const back = await reverseTrade(db, id, { by, reason }, now);
						return back === null || isRefusal(back)
							? back
							: { trade: await adminTradeAnswer(db, back) };
					})
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (result === null) {
					return yield* refuse(404, "No such trade", PRIVATE);
				}
				if (isRefusal(result)) {
					return yield* refuseTrade(result);
				}
				return c.json(result, 200, PRIVATE);
			})
		)
	);
}
