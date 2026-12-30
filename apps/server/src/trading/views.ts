import type {
	LiveTrade,
	LiveTradeSide,
	TradeOffer,
	TradeOfferStatus,
	TradePlayer,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { tradePlayer } from "./players";
import {
	givesOf,
	otherSide,
	type StoredTrade,
	type TradeSide,
} from "./trade-model";

// Trades as the API answers with them, told from one merc's side. A swap that
// is being made reads as open: it is over in a moment, one way or the other.

const iso = (at: Date | null) => at?.toISOString() ?? null;

function offerStatus(trade: StoredTrade, now: Date): TradeOfferStatus {
	switch (trade.status) {
		case "open":
			return trade.expiresAt.getTime() <= now.getTime() ? "expired" : "open";
		case "settling":
		case "waiting":
			return "open";
		case "complete":
			return "accepted";
		default:
			return trade.status;
	}
}

export function offerView(
	trade: StoredTrade,
	side: TradeSide,
	partner: TradePlayer,
	now: Date
): TradeOffer {
	const status = offerStatus(trade, now);
	return {
		closedAt: iso(
			status === "expired"
				? (trade.closedAt ?? trade.expiresAt)
				: trade.closedAt
		),
		counterOf: trade.counterOf,
		createdAt: trade.createdAt.toISOString(),
		expiresAt: trade.expiresAt.toISOString(),
		hash: trade.hash,
		id: trade._id,
		incoming: side === "b",
		message: trade.message,
		number: trade.number,
		partner,
		status,
		theirItems: givesOf(trade, otherSide(side)),
		waitsUntil: iso(trade.waitsUntil ?? null),
		yourItems: givesOf(trade, side),
	};
}

export async function offerAnswer(
	db: Db,
	trade: StoredTrade,
	steamId: string,
	now: Date
): Promise<TradeOffer> {
	const side = trade.a === steamId ? "a" : "b";
	const partner = await tradePlayer(db, trade[otherSide(side)], now);
	return offerView(trade, side, partner, now);
}

export async function liveAnswer(
	db: Db,
	trade: StoredTrade,
	steamId: string,
	now: Date
): Promise<LiveTrade> {
	const side = trade.a === steamId ? "a" : "b";
	const partner = await tradePlayer(db, trade[otherSide(side)], now);
	const sideView = (of: TradeSide): LiveTradeSide => {
		const kept = trade.live?.[of];
		return {
			confirmed: kept?.confirmed ?? false,
			items: givesOf(trade, of),
			present: kept?.present ?? false,
			ready: kept?.ready ?? false,
		};
	};
	return {
		chat: [...(trade.live?.system ?? []), ...(trade.live?.chat ?? [])]
			.sort((one, other) => one.at.getTime() - other.at.getTime())
			.map(({ at, by, id, text }) => ({
				at: at.toISOString(),
				id,
				mine: by === steamId,
				system: by === null,
				text,
			})),
		closedAt: iso(trade.closedAt),
		id: trade._id,
		note: trade.note,
		partner,
		rev: trade.rev,
		startedAt: trade.createdAt.toISOString(),
		status:
			trade.status === "waiting" ||
			trade.status === "cancelled" ||
			trade.status === "complete" ||
			trade.status === "expired" ||
			trade.status === "failed"
				? trade.status
				: "open",
		them: sideView(otherSide(side)),
		you: sideView(side),
	};
}
