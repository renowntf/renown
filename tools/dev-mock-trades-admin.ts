// The Trades page of the control room in the mock API: example trades, the
// rules with their last changes, reports, and taking one back. EXAMPLE DATA ONLY, gone when the mock stops.

import type {
	AdminTrade,
	AdminTradeReport,
	AdminTradeWords,
	TradeRulesChange,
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
const CHANGES: TradeRulesChange[] = [
	{
		at: new Date(Date.now() - 2 * DAY).toISOString(),
		by: "Example Admin",
		from: { ...DEFAULT_TRADE_RULES, dailyBars: 200 },
		rev: 1,
		to: DEFAULT_TRADE_RULES,
	},
];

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
		oneSided: false,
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
		oneSided: true,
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
		oneSided: false,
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

let reports: AdminTradeReport[] = [
	{
		about: SCOUT,
		at: ago(4 * HOUR),
		by: HEAVY,
		id: "example-report-1",
		note: "Example note",
		reason: "abuse",
		tradeId: "example-trade-2",
	},
];

const WORDS: AdminTradeWords = {
	lines: [
		{ at: ago(5 * HOUR), by: SCOUT.name, text: "Example line" },
		{ at: ago(5 * HOUR), by: HEAVY.name, text: "Example answer" },
	],
	message: { by: SCOUT.name, text: "Example message" },
};

/** The reports: the open ones, the words of one, and closing one. */
function handleReports(post: boolean, id: string, action: string): MockAnswer {
	if (!post) {
		return ok({ reports });
	}
	if (!reports.some((report) => report.id === id)) {
		return refuse("No such report", 404);
	}
	if (action === "words") {
		return ok(WORDS);
	}
	reports = reports.filter((report) => report.id !== id);
	return ok({ ok: true });
}

/** Answers a request under /api/renown/admin/trades, else null. */
export async function handleMockAdminTrades(
	request: Request
): Promise<MockAnswer | null> {
	const { pathname, searchParams } = new URL(request.url);
	if (!(pathname === BASE || pathname.startsWith(`${BASE}/`))) {
		return null;
	}
	const [first = "", second = "", third = ""] = pathname
		.slice(BASE.length + 1)
		.split("/");
	if (first === "reports") {
		return handleReports(request.method === "POST", second, third);
	}
	if (request.method === "GET") {
		const merc = searchParams.get("merc");
		return ok({
			changes: CHANGES,
			rules,
			trades: TRADES.filter(
				({ a, b }) => !merc || a.id === merc || b.id === merc
			),
		});
	}
	const body = await readJsonBody(request);
	if (first === "rules") {
		const to = parseTradeRules(body);
		CHANGES.unshift({
			at: ago(0),
			by: "Example Admin",
			from: rules,
			rev: CHANGES.length + 1,
			to,
		});
		rules = to;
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
