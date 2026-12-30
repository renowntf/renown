import {
	TRADE_REVERSAL_REASON_MAX,
	TRADE_RULE_LIMITS,
	type TradeRuleNumber,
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
import { listCursorOf } from "../lib/list-cursor";
import { changedMeanwhile, OLD_PAGE } from "../lib/stale-page";
import { Database } from "../services/database";
import { adminTradeAnswer, adminTrades } from "../trading/admin-trades";
import { reverseTrade } from "../trading/reversal";
import { saveTradeRules } from "../trading/rules-log";
import { isRefusal } from "../trading/trade-model";
import {
	closeReport,
	readReportWords,
	tradeReports,
} from "../trading/trade-reports";
import { PRIVATE } from "./portal-headers";
import { requireOwnSite } from "./queue";
import {
	refuseTrade,
	requireTradingOpen,
	requireWallets,
	TRADES_UNAVAILABLE,
} from "./trades-gate";

// The control room's Trades page. Admins and mods can look and handle
// reports; only an admin who just passed the second step sets the rules or
// takes a trade back. For staff too, 404 while RENOWN_TRADING is off.
//
//   GET  /api/renown/admin/trades?merc=<steam id>  { changes, rules, trades }
//   POST /api/renown/admin/trades/rules            TradeRules and `from`, the
//                                                  rules the page showed ->
//                                                  { rules }; 409 when others
//                                                  are set by now
//   POST /api/renown/admin/trades/:id/reverse      { reason } -> { trade }
//   GET  /api/renown/admin/trades/reports?after=<next>  { next, reports }:
//                                                  the open ones, a page
//   POST /api/renown/admin/trades/reports/:id/words  {} -> what was written;
//                                                  who read it is logged
//   POST /api/renown/admin/trades/reports/:id/close  {} -> { ok }; who
//                                                  closed it is in the staff log

const STEAM_ID = /^\d{17}$/;

/** A whole number of the rules, up to the most it can be. */
const upTo = (name: TradeRuleNumber) =>
	z.number().int().min(0).max(TRADE_RULE_LIMITS[name]);

const rulesSchema = z.object({
	bars: z.boolean(),
	bigBars: upTo("bigBars"),
	blockedItems: z
		.array(z.string().max(120))
		.max(TRADE_RULE_LIMITS.blockedItems),
	dailyBars: upTo("dailyBars"),
	dailyBarsIn: upTo("dailyBarsIn"),
	dailyTrades: upTo("dailyTrades"),
	gapBars: upTo("gapBars"),
	heads: z.boolean(),
	items: z.boolean(),
	missions: upTo("missions"),
	signInHours: upTo("signInHours"),
	steamDays: upTo("steamDays"),
	waitHours: upTo("waitHours"),
});
const saveSchema = rulesSchema.extend({ from: rulesSchema.optional() });
const reverseSchema = z.object({
	reason: z.string().trim().min(3).max(TRADE_REVERSAL_REASON_MAX),
});

export function registerTradeAdminRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/admin/trades",
		route(
			Effect.fn("GET /api/renown/admin/trades")(function* (c) {
				yield* requireTradingOpen(c);
				yield* requireArea(c, "players");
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
				yield* requireTradingOpen(c);
				const by = yield* requireAdmin(c, "critical");
				yield* requireOwnSite(c, "Trades are set on Renown only");
				yield* requireJson(c, "Trade rules take JSON");
				const { from, ...rules } = yield* decode(
					saveSchema,
					yield* jsonBody(c),
					400,
					"Not trade rules"
				);
				if (!from) {
					return yield* refuse(409, OLD_PAGE, PRIVATE);
				}
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const saved = yield* database
					.run((db) => saveTradeRules(db, rules, by, now, from))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (!saved) {
					return yield* refuse(409, changedMeanwhile("the rules"), PRIVATE);
				}
				return c.json({ rules: saved }, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/trades/:id/reverse",
		route(
			Effect.fn("POST /api/renown/admin/trades/:id/reverse")(function* (c) {
				yield* requireTradingOpen(c);
				const by = yield* requireAdmin(c, "critical");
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

	app.get(
		"/api/renown/admin/trades/reports",
		route(
			Effect.fn("GET /api/renown/admin/trades/reports")(function* (c) {
				yield* requireTradingOpen(c);
				yield* requireArea(c, "players");
				const database = yield* Database;
				const page = yield* database
					.run((db) => tradeReports(db, listCursorOf(c.req.query("after"))))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json(page, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/admin/trades/reports/:id/words",
		route(
			Effect.fn("POST /api/renown/admin/trades/reports/:id/words")(
				function* (c) {
					yield* requireTradingOpen(c);
					const by = yield* requireArea(c, "players");
					yield* requireOwnSite(c, "Reports are read on Renown only");
					yield* requireJson(c, "Reports take JSON");
					const id = c.req.param("id") ?? "";
					const database = yield* Database;
					const now = new Date(yield* Clock.currentTimeMillis);
					const words = yield* database
						.run((db) => readReportWords(db, id, by, now))
						.pipe(orUnavailable(TRADES_UNAVAILABLE));
					if (!words) {
						return yield* refuse(404, "No such report", PRIVATE);
					}
					return c.json(words, 200, PRIVATE);
				}
			)
		)
	);

	app.post(
		"/api/renown/admin/trades/reports/:id/close",
		route(
			Effect.fn("POST /api/renown/admin/trades/reports/:id/close")(
				function* (c) {
					yield* requireTradingOpen(c);
					const staff = yield* requireArea(c, "players");
					yield* requireOwnSite(c, "Reports are closed on Renown only");
					yield* requireJson(c, "Reports take JSON");
					const id = c.req.param("id") ?? "";
					const now = new Date(yield* Clock.currentTimeMillis);
					const database = yield* Database;
					const closed = yield* database
						.run((db) => closeReport(db, id, staff, now))
						.pipe(orUnavailable(TRADES_UNAVAILABLE));
					if (!closed) {
						return yield* refuse(404, "No such report", PRIVATE);
					}
					return c.json({ ok: true }, 200, PRIVATE);
				}
			)
		)
	);
}
