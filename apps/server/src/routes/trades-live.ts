import { TRADE_CHAT_MAX } from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";
import type { Db } from "mongodb";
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
import {
	confirmLive,
	putItems,
	sayLive,
	setReady,
} from "../trading/live-table";
import {
	joinLive,
	leaveLive,
	readLive,
	startLive,
} from "../trading/live-trade";
import type { LiveAnswer } from "../trading/live-write";
import { isRefusal } from "../trading/trade-model";
import { liveAnswer } from "../trading/views";
import { PRIVATE } from "./portal-headers";
import { stacksSchema } from "./trades";
import {
	refuseTrade,
	requireTradeChange,
	requireTradeDeal,
	requireTrader,
	TRADES_UNAVAILABLE,
} from "./trades-gate";

// Live trades: two mercs at one counter (trading/live-trade.ts). Only those
// two can see one; anybody else gets the 404 of a trade that does not exist.
//
//   POST /api/renown/trades/live              { with } -> { trade }
//   GET  /api/renown/trades/live/:id?rev=     { trade }, or { rev } when
//                                             nothing changed since
//   POST /api/renown/trades/live/:id/join     {}
//   POST /api/renown/trades/live/:id/leave    {}
//   POST /api/renown/trades/live/:id/items    { items }
//   POST /api/renown/trades/live/:id/chat     { text }
//   POST /api/renown/trades/live/:id/ready    { ready, rev }
//   POST /api/renown/trades/live/:id/confirm  { rev }
//
// Each step answers { trade }, and a refused one { error, trade }: the page
// shows the trade as it is now.

const NO_TRADE = "No such trade";
const BAD_REQUEST = "Not a step of a trade";

const revSchema = z.number().int().min(0);
const startSchema = z.object({ with: z.string().regex(/^\d{17}$/) });
const nothingSchema = z.object({});
const itemsSchema = z.object({ items: stacksSchema });
const chatSchema = z.object({ text: z.string().max(TRADE_CHAT_MAX * 2) });
const readySchema = z.object({ ready: z.boolean(), rev: revSchema });
const confirmSchema = z.object({ rev: revSchema });

type Step = (
	db: Db,
	steamId: string,
	id: string,
	now: Date
) => Promise<LiveAnswer | null>;

/** Makes one step at the counter and answers the trade after it. */
const makeStep = Effect.fnUntraced(function* (
	c: AppContext,
	steamId: string,
	step: Step
) {
	const id = c.req.param("id") ?? "";
	const database = yield* Database;
	const now = new Date(yield* Clock.currentTimeMillis);
	const made = yield* database
		.run(async (db) => {
			const answer = await step(db, steamId, id, now);
			return (
				answer && {
					refused: answer.refused,
					trade: await liveAnswer(db, answer.trade, steamId, now),
				}
			);
		})
		.pipe(orUnavailable(TRADES_UNAVAILABLE));
	if (!made) {
		return yield* refuse(404, NO_TRADE, PRIVATE);
	}
	return made.refused
		? c.json(
				{ error: made.refused.error, trade: made.trade },
				made.refused.status,
				PRIVATE
			)
		: c.json({ trade: made.trade }, 200, PRIVATE);
});

export function registerLiveTradeRoutes(app: Hono<AppEnv>): void {
	app.post(
		"/api/renown/trades/live",
		route(
			Effect.fn("POST /api/renown/trades/live")(function* (c) {
				const steamId = yield* requireTradeDeal(c);
				const sent = yield* decode(
					startSchema,
					yield* jsonBody(c),
					400,
					BAD_REQUEST
				);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const started = yield* database
					.run(async (db) => {
						const result = await startLive(db, steamId, sent.with, now);
						return isRefusal(result)
							? result
							: { trade: await liveAnswer(db, result, steamId, now) };
					})
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (isRefusal(started)) {
					return yield* refuseTrade(started);
				}
				return c.json(started, 200, PRIVATE);
			})
		)
	);

	app.get(
		"/api/renown/trades/live/:id",
		route(
			Effect.fn("GET /api/renown/trades/live/:id")(function* (c) {
				const steamId = yield* requireTrader(c);
				const id = c.req.param("id") ?? "";
				const rev = Number(c.req.query("rev") ?? Number.NaN);
				const database = yield* Database;
				const now = new Date(yield* Clock.currentTimeMillis);
				const answer = yield* database
					.run(async (db) => {
						const trade = await readLive(db, steamId, id, now);
						if (!trade) {
							return null;
						}
						return trade.rev === rev
							? { rev }
							: { trade: await liveAnswer(db, trade, steamId, now) };
					})
					.pipe(orUnavailable(TRADES_UNAVAILABLE));
				if (!answer) {
					return yield* refuse(404, NO_TRADE, PRIVATE);
				}
				return c.json(answer, 200, PRIVATE);
			})
		)
	);

	/** A route for one step: its body, and what it does. */
	function stepRoute<Schema extends z.ZodType>(
		action: string,
		schema: Schema,
		stepOf: (body: z.output<Schema>) => Step,
		requireMerc: typeof requireTradeDeal = requireTradeDeal
	): void {
		app.post(
			`/api/renown/trades/live/:id/${action}`,
			route(
				Effect.fn(`POST /api/renown/trades/live/:id/${action}`)(function* (c) {
					const steamId = yield* requireMerc(c);
					const body = yield* decode(
						schema,
						yield* jsonBody(c),
						400,
						BAD_REQUEST
					);
					return yield* makeStep(c, steamId, stepOf(body));
				})
			)
		);
	}

	stepRoute("join", nothingSchema, () => joinLive);
	stepRoute("leave", nothingSchema, () => leaveLive, requireTradeChange);
	stepRoute(
		"items",
		itemsSchema,
		({ items }) =>
			(db, steamId, id, now) =>
				putItems(db, steamId, id, items, now)
	);
	stepRoute(
		"chat",
		chatSchema,
		({ text }) =>
			(db, steamId, id, now) =>
				sayLive(db, steamId, id, text, now)
	);
	stepRoute(
		"ready",
		readySchema,
		({ ready, rev }) =>
			(db, steamId, id, now) =>
				setReady(db, steamId, id, ready, rev, now)
	);
	stepRoute(
		"confirm",
		confirmSchema,
		({ rev }) =>
			(db, steamId, id, now) =>
				confirmLive(db, steamId, id, rev, now)
	);
}
