import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { MiddlewareHandler } from "hono";

import { staffOfSession } from "../admin-access";
import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import { createRateWindow, takeRatePlaces } from "../chat/chat-rate";
import {
	type AppContext,
	type AppEnv,
	orUnavailable,
	refuse,
	requireJson,
	requireSession,
	route,
} from "../http";
import { requireStaffStep } from "../second-step-guard";
import { Auth } from "../services/auth";
import { Database } from "../services/database";
import { requireSteamId } from "../steam-required";
import { readTradeRules } from "../trading/rules-store";
import type { TradeRefusal } from "../trading/trade-model";
import { signInWait } from "../trading/trade-waits";
import { setTradingOpen } from "../trading/trading-open";
import { PRIVATE } from "./portal-headers";
import { requireOwnSite } from "./queue";

// What every trade route asks first. Trading is behind RENOWN_TRADING, off by
// default: while it is off, each of them answers 404 to everybody, before it
// looks at who asks. With "staff", only admins and mods who passed their second
// step get in, to try it with each other; everybody else still gets the 404.

export const TRADES_UNAVAILABLE = "Trading is not available right now";

/** Whether trading runs, for everybody or for staff. */
const tradingRuns = () =>
	env.RENOWN_TRADING === "on" || env.RENOWN_TRADING === "staff";

/** A 404 answer while trading is switched off, and to everybody but staff
 * while only they try it. */
export const requireTradingOpen = Effect.fnUntraced(function* (c: AppContext) {
	const on = tradingRuns();
	const forStaff = env.RENOWN_TRADING === "staff";
	setTradingOpen(on, forStaff);
	if (!on) {
		return yield* refuse(404, "Not found", PRIVATE);
	}
	if (forStaff) {
		const auth = yield* Auth;
		const session = yield* auth.session(c.req.raw.headers);
		const staff = staffOfSession(session);
		if (!(session && staff)) {
			return yield* refuse(404, "Not found", PRIVATE);
		}
		yield* requireStaffStep(session, staff.id);
	}
});

/** The paths trading answers on. */
export const TRADE_PATHS = [
	"/api/renown/trades",
	"/api/renown/trades/*",
	"/api/renown/admin/trades",
	"/api/renown/admin/trades/*",
] as const;

const openAnswer = route(
	Effect.fn("Whether trading is open")(function* (c) {
		yield* requireTradingOpen(c);
		return new Response();
	})
);

/** The same 404 before anything else is asked of a request, its size too.
 * index.ts puts it in front of the size limits. */
export const closedTradesAnswer: MiddlewareHandler<AppEnv> = async (
	c,
	next
) => {
	if (env.RENOWN_TRADING !== "on") {
		const answer = await openAnswer(c);
		if (!answer.ok) {
			return answer;
		}
	}
	await next();
};

/** The signed-in merc: their Steam id, and when this browser signed in. */
export const requireTraderSession = Effect.fnUntraced(function* (
	c: AppContext
) {
	yield* requireTradingOpen(c);
	const session = yield* requireSession(c, PRIVATE);
	const steamId = yield* requireSteamId(session.user.id, "trades", PRIVATE, {
		steam64: true,
	});
	const { createdAt } = (session.session ?? {}) as { createdAt?: unknown };
	return { signedInAt: createdAt, steamId };
});

/** The Steam id of the signed-in merc. */
export const requireTrader = Effect.fnUntraced(function* (c: AppContext) {
	return (yield* requireTraderSession(c)).steamId;
});

const requireChange = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireTradingOpen(c);
	yield* requireOwnSite(c, "Trades are made on Renown only");
	yield* requireJson(c, "Trades take JSON");
	const trader = yield* requireTraderSession(c);
	yield* requireWallets();
	return trader;
});

/** The same for a request that changes something: from the site's own pages
 * only, and not while the bar wallets are held. */
export const requireTradeChange = Effect.fnUntraced(function* (c: AppContext) {
	return (yield* requireChange(c)).steamId;
});

/** The same for a request that puts something into a trade or agrees to one:
 * not from a browser that signed in a short time ago. */
export const requireTradeDeal = Effect.fnUntraced(function* (c: AppContext) {
	const { signedInAt, steamId } = yield* requireChange(c);
	const database = yield* Database;
	const now = new Date(yield* Clock.currentTimeMillis);
	const rules = yield* database
		.run((db) => readTradeRules(db))
		.pipe(orUnavailable(TRADES_UNAVAILABLE));
	const wait = signInWait(rules, signedInAt, now);
	if (wait) {
		return yield* refuse(403, wait, PRIVATE);
	}
	return steamId;
});

/** Looking up mercs and backpacks, per merc: 30 a minute, 300 an hour. */
export const tradeLookRate = createRateWindow([
	{ lines: 30, windowMs: 60_000 },
	{ lines: 300, windowMs: 3_600_000 },
]);

/** The Steam id of a merc who looks somebody up, counted. */
export const requireTradeLook = Effect.fnUntraced(function* (c: AppContext) {
	const steamId = yield* requireTrader(c);
	const places = takeRatePlaces(
		[{ key: steamId, window: tradeLookRate }],
		yield* Clock.currentTimeMillis
	);
	if ("waitSeconds" in places) {
		return yield* refuse(429, "You looked up a lot. Wait a moment.", {
			...PRIVATE,
			"Retry-After": String(places.waitSeconds),
		});
	}
	return steamId;
});

/** A 503 answer while the bar wallets are held (bars-ready.ts). */
export const requireWallets = Effect.fnUntraced(function* () {
	if (!barsReady()) {
		return yield* refuse(503, BARS_NOT_READY, {
			...PRIVATE,
			...BARS_RETRY_AFTER,
		});
	}
});

export function refuseTrade({ error, status }: TradeRefusal) {
	return refuse(status, error, PRIVATE);
}
