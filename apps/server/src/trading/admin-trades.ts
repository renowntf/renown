import type { AdminTrade, AdminTrades } from "@renown/game-data";
import type { Db } from "mongodb";

import { traderName } from "./names";
import { readTradeRules } from "./rules-store";
import { type StoredTrade, tradesOf } from "./trade-model";

// Trades as the control room lists them. Staff see what changed hands and
// why it ended, not what the two mercs wrote to each other.

const TRADES_SHOWN = 50;

export function adminTrade(
	trade: StoredTrade,
	names: ReadonlyMap<string, string>
): AdminTrade {
	const side = (id: string, gives: AdminTrade["a"]["gives"]) => ({
		gives,
		id,
		name: names.get(id) ?? id,
	});
	const { reversal } = trade;
	return {
		a: side(trade.a, trade.aGives),
		b: side(trade.b, trade.bGives),
		closedAt: trade.closedAt?.toISOString() ?? null,
		createdAt: trade.createdAt.toISOString(),
		id: trade._id,
		kind: trade.kind,
		note: trade.note,
		reversal: reversal && {
			at: reversal.at.toISOString(),
			by: reversal.by.name,
			failure: reversal.failure,
			reason: reversal.reason,
			state: reversal.state,
		},
		reverses: trade.reverses,
		status: trade.status,
	};
}

export async function adminTradeAnswer(
	db: Db,
	trade: StoredTrade
): Promise<AdminTrade> {
	return adminTrade(
		trade,
		new Map([
			[trade.a, await traderName(db, trade.a)],
			[trade.b, await traderName(db, trade.b)],
		])
	);
}

/** The newest trades, or the newest of one merc. */
export async function adminTrades(
	db: Db,
	merc: string | null
): Promise<AdminTrades> {
	const trades = await tradesOf(db)
		.find(merc ? { members: merc } : {})
		.sort({ createdAt: -1 })
		.limit(TRADES_SHOWN)
		.toArray();
	const ids = [...new Set(trades.flatMap((trade) => trade.members))];
	const names = new Map(
		await Promise.all(
			ids.map(async (id) => [id, await traderName(db, id)] as const)
		)
	);
	return {
		rules: await readTradeRules(db),
		trades: trades.map((trade) => adminTrade(trade, names)),
	};
}
