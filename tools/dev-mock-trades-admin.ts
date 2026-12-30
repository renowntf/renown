// The Trades page of the control room in the mock API: example trades, the
// rules, and taking one back. EXAMPLE DATA ONLY, gone when the mock stops.

import type {
	AdminTrade,
	TradeStack,
} from "../packages/game-data/src/index";
import {
	canReverseTrade,
	DEFAULT_TRADE_RULES,
	parseTradeRules,
	TRADE_BARS_ID,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import { headGood, itemGood } from "./dev-mock-trades-players";

const BASE = "/api/renown/admin/trades";
const HEAVY = { id: "76561190000000001", name: "Example Heavy" };
const MEDIC = { id: "76561190000000002", name: "Example Medic" };
const SCOUT = { id: "76561190000000003", name: "Example Scout" };

let rules = DEFAULT_TRADE_RULES;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const stack = (itemId: string, count = 1): TradeStack => ({ count, itemId });

const TRADES: AdminTrade[] = [
	{
		a: { ...HEAVY, gives: [stack(TRADE_BARS_ID, 40)] },
		b: { ...MEDIC, gives: [stack(itemGood("hat"))] },
		closedAt: ago(HOUR),
		createdAt: ago(3 * HOUR),
		id: "example-trade-1",
		kind: "offer",
		note: null,
		reversal: null,
		reverses: null,
		status: "accepted",
	},
	{
		a: { ...SCOUT, gives: [stack(headGood("robot", 1), 3)] },
		b: { ...HEAVY, gives: [] },
		closedAt: null,
		createdAt: ago(5 * HOUR),
		id: "example-trade-2",
		kind: "offer",
		note: null,
		reversal: null,
		reverses: null,
		status: "open",
	},
	{
		a: { ...MEDIC, gives: [stack(itemGood("frame"))] },
		b: { ...SCOUT, gives: [stack(TRADE_BARS_ID, 12)] },
		closedAt: ago(DAY),
		createdAt: ago(DAY),
		id: "example-trade-3",
		kind: "live",
		note: null,
		reversal: {
			at: ago(HOUR),
			by: "Example Admin",
			failure: "Example Medic does not have 12 Australium bars free to trade.",
			reason: "Example reason",
			state: "failed",
		},
		reverses: null,
		status: "complete",
	},
];

/** Answers a request under /api/renown/admin/trades, else null. */
export async function handleMockAdminTrades(
	request: Request
): Promise<MockAnswer | null> {
	const { pathname, searchParams } = new URL(request.url);
	if (!(pathname === BASE || pathname.startsWith(`${BASE}/`))) {
		return null;
	}
	const [first = "", second = ""] = pathname.slice(BASE.length + 1).split("/");
	if (request.method === "GET") {
		const merc = searchParams.get("merc");
		return ok({
			rules,
			trades: TRADES.filter(
				({ a, b }) => !merc || a.id === merc || b.id === merc
			),
		});
	}
	const body = await readJsonBody(request);
	if (first === "rules") {
		rules = parseTradeRules(body);
		return ok({ rules });
	}
	const trade = TRADES.find((entry) => entry.id === first);
	if (!(trade && second === "reverse")) {
		return refuse("No such trade", 404);
	}
	if (!canReverseTrade(trade)) {
		return refuse("Only a trade that went through can be taken back.", 409);
	}
	trade.reversal = {
		at: ago(0),
		by: "Example Admin",
		failure: null,
		reason: String(body.reason ?? ""),
		state: "done",
	};
	return ok({ trade });
}
