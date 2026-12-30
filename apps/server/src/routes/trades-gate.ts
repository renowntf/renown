import { env } from "@renown/env/server";
import { Effect } from "effect";

import { BARS_NOT_READY, BARS_RETRY_AFTER, barsReady } from "../bars-ready";
import {
	type AppContext,
	refuse,
	requireJson,
	requireSession,
} from "../http";
import { requireSteamId } from "../steam-required";
import type { TradeRefusal } from "../trading/trade-model";
import { setTradingOpen } from "../trading/trading-open";
import { PRIVATE } from "./portal-headers";
import { requireOwnSite } from "./queue";

// What every trade route asks first. Trading is behind RENOWN_TRADING, off by
// default: while it is off, each of them answers 404 to everybody, before it
// looks at who asks.

export const TRADES_UNAVAILABLE = "Trading is not available right now";

/** A 404 answer while trading is switched off. */
export const requireTradingOpen = Effect.fnUntraced(function* () {
	const on = env.RENOWN_TRADING === "on";
	setTradingOpen(on);
	if (!on) {
		return yield* refuse(404, "Not found", PRIVATE);
	}
});

/** The Steam id of the signed-in merc. */
export const requireTrader = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireTradingOpen();
	const session = yield* requireSession(c, PRIVATE);
	return yield* requireSteamId(session.user.id, "trades", PRIVATE, {
		steam64: true,
	});
});

/** The same for a request that changes something: from the site's own pages
 * only, and not while the bar wallets are held. */
export const requireTradeChange = Effect.fnUntraced(function* (c: AppContext) {
	yield* requireTradingOpen();
	yield* requireOwnSite(c, "Trades are made on Renown only");
	yield* requireJson(c, "Trades take JSON");
	const steamId = yield* requireTrader(c);
	yield* requireWallets();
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
