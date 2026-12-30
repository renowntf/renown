import { TRADE_MAX_STACKS, TRADE_MESSAGE_MAX } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import { z } from "zod";

import {
	type AppContext,
	type AppEnv,
	decode,
	jsonBody,
	orUnavailable,
	refuse,
	route,
} from "../http";
import { Database } from "../services/database";
import { acceptOffer } from "../trading/accept-offer";
import { partnerGoods, tradeBoard, tradePartners } from "../trading/board";
import {
	closeOffer,
	createOffer,
	isOnRenown,
	type OfferResult,
} from "../trading/offers";
import { tradePlayer } from "../trading/players";
import { isRefusal } from "../trading/trade-model";
import { offerAnswer } from "../trading/views";
import { PRIVATE } from "./portal-headers";
import {
	refuseTrade,
	requireTradeChange,
	requireTradeDeal,
	requireTradeLook,
	requireTraderSession,
	TRADES_UNAVAILABLE,
} from "./trades-gate";

// The trading post (docs/internal/trading.mdx), for a merc with Steam. All of
// it answers 404 while RENOWN_TRADING is off (trades-gate.ts).
//
//   GET  /api/renown/trades                  the board
//   GET  /api/renown/trades/partners?q=      { partners }
//   GET  /api/renown/trades/inventory/:id    { hidden, items, player }; with
//                                              ?counter=<offer id> also what
//                                              lies in their offer to you
//   POST /api/renown/trades/offers           { to, give, get, message, key,
//                                              counterOf? } -> { offer }
//   POST /api/renown/trades/offers/:id/accept   { hash } -> { offer }
//   POST /api/renown/trades/offers/:id/decline  {} -> { offer }
//   POST /api/renown/trades/offers/:id/cancel   {} -> { offer }
//
// Who a merc blocked, their backpack and reports are in trades-choices.ts, live
// trades in trades-live.ts, the staff's side in trades-admin.ts.

const NO_OFFER = "No such offer";
const STEAM_ID = /^\d{17}$/;
const QUERY_MAX = 80;

const stackSchema = z.object({
	count: z.number().int().min(1).max(1_000_000),
	itemId: z.string().min(1).max(120),
});
/** One side of a trade as sent. What is in it is checked with the rules. */
export const stacksSchema = z.array(stackSchema).max(TRADE_MAX_STACKS * 2);

const offerSchema = z.object({
	counterOf: z.string().max(64).nullish(),
	get: stacksSchema,
	give: stacksSchema,
	key: z.string().min(8).max(64),
	message: z
		.string()
		.max(TRADE_MESSAGE_MAX * 4)
		.optional(),
	to: z.string().regex(STEAM_ID),
});
const acceptSchema = z.object({ hash: z.string().min(1).max(64) });

const answerOffer = Effect.fnUntraced(function* (
	c: AppContext,
	steamId: string,
	result: OfferResult,
	now: Date
) {
	if (result === null) {
		return yield* refuse(404, NO_OFFER, PRIVATE);
	}
	if (isRefusal(result)) {
		return yield* refuseTrade(result);
	}
	const database = yield* Database;
	const offer = yield* database
		.run((db) => offerAnswer(db, result, steamId, now))
		.pipe(orUnavailable(TRADES_UNAVAILABLE));
	return c.json({ offer }, 200, PRIVATE);
});

export function registerTradeRoutes(app: Hono<AppEnv>): void {
	app.get(
		"/api/renown/trades",
		route(
			Effect.fn("GET /api/renown/trades")(function* (c) {
				const { signedInAt, steamId } = yield* requireTraderSession(c);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const board = yield* database
					.run((db) => tradeBoard(db, steamId, now, signedInAt))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json(board, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/trades/partners",
		route(
			Effect.fn("GET /api/renown/trades/partners")(function* (c) {
				const steamId = yield* requireTradeLook(c);
				const query = (c.req.query("q") ?? "").trim().slice(0, QUERY_MAX);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const partners = yield* database
					.run((db) => tradePartners(db, steamId, query, now))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return c.json({ partners }, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/trades/inventory/:id",
		route(
			Effect.fn("GET /api/renown/trades/inventory/:id")(function* (c) {
				const by = yield* requireTradeLook(c);
				const id = c.req.param("id") ?? "";
				const offerId = (c.req.query("counter") ?? "").slice(0, QUERY_MAX);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const found = STEAM_ID.test(id)
					? yield* database
							.run(async (db) =>
								(await isOnRenown(db, id))
									? {
											...(await partnerGoods(
												db,
												by,
												id,
												now,
												offerId || undefined
											)),
											player: await tradePlayer(db, id, now),
										}
									: null
							)
							.pipe(orUnavailable(TRADES_UNAVAILABLE))
					: null;
				if (!found) {
					return yield* refuse(409, "That merc is not on Renown.", PRIVATE);
				}
				return c.json(found, 200, PRIVATE);
			})
		)
	);

	app.post(
		"/api/renown/trades/offers",
		route(
			Effect.fn("POST /api/renown/trades/offers")(function* (c) {
				const steamId = yield* requireTradeDeal(c);
				const sent = yield* decode(
					offerSchema,
					yield* jsonBody(c),
					400,
					"Not a trade offer"
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) =>
						createOffer(
							db,
							steamId,
							{
								...sent,
								counterOf: sent.counterOf ?? null,
								message: sent.message ?? "",
							},
							now
						)
					)
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return yield* answerOffer(c, steamId, result, now);
			})
		)
	);

	app.post(
		"/api/renown/trades/offers/:id/accept",
		route(
			Effect.fn("POST /api/renown/trades/offers/:id/accept")(function* (c) {
				const steamId = yield* requireTradeDeal(c);
				const { hash } = yield* decode(
					acceptSchema,
					yield* jsonBody(c),
					400,
					"Say which contents you accept"
				);
				const id = c.req.param("id") ?? "";
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const result = yield* database
					.run((db) => acceptOffer(db, steamId, id, hash, now))
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				return yield* answerOffer(c, steamId, result, now);
			})
		)
	);

	for (const action of ["cancel", "decline"] as const) {
		app.post(
			`/api/renown/trades/offers/:id/${action}`,
			route(
				Effect.fn(`POST /api/renown/trades/offers/:id/${action}`)(
					function* (c) {
						const steamId = yield* requireTradeChange(c);
						const id = c.req.param("id") ?? "";
						const database = yield* Database;
						const now = new Date(yield* Clock.currentTimeMillis);
						const result = yield* database
							.run((db) => closeOffer(db, steamId, id, action, now))
							.pipe(orUnavailable(TRADES_UNAVAILABLE));
						return yield* answerOffer(c, steamId, result, now);
					}
				)
			)
		);
	}
}
