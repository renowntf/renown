// Types and pure helpers of the trading post (trading.tsx): which desk is
// open, and how the offers sort into their three boxes.

import type { TradeOffer, TradePlayer, TradeStack } from "@renown/game-data";

/** A trade link: /items?trade=<player id>#trade opens an offer to them. */
export const TRADE_PARAM = "trade";

export type OfferBox = "history" | "incoming" | "sent";

export type Desk =
	| {
			counter: TradeOffer | null;
			kind: "offer";
			partner: TradePlayer;
			start?: readonly TradeStack[];
	  }
	| { kind: "live"; tradeId: string };

export interface OfferBoxEntry {
	id: OfferBox;
	label: string;
	offers: readonly TradeOffer[];
}

/** The offers in their boxes: open ones in or out, closed ones in history. */
export function offerBoxes(
	offers: readonly TradeOffer[]
): readonly OfferBoxEntry[] {
	const incoming = offers.filter(
		(offer) => offer.status === "open" && offer.incoming
	);
	const sent = offers.filter(
		(offer) => offer.status === "open" && !offer.incoming
	);
	const history = offers.filter((offer) => offer.status !== "open");
	return [
		{
			id: "incoming",
			label: "Incoming",
			offers: incoming,
		},
		{
			id: "sent",
			label: "Sent",
			offers: sent,
		},
		{
			id: "history",
			label: "History",
			offers: history,
		},
	];
}
