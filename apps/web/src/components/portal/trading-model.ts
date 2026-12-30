// Types and pure helpers of the trading post (trading.tsx): which desk is
// open, and how the offers sort into their three boxes.

import type { TradeOffer, TradePlayer, TradeStack } from "@renown/game-data";

import { countLine, timeAway } from "./trade-parts";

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

/** What an accepted offer came to: the swap is made, or a large or one-sided
 * offer has only begun its wait. Then nothing has changed hands, and the same
 * merc accepts it a second time after the wait. */
export function acceptOutcome(
	offer: TradeOffer,
	answer: TradeOffer | null,
	now: number
): { traded: boolean; words: string } {
	if (answer?.status === "open") {
		return {
			traded: false,
			words: answer.waitsUntil
				? `Nothing has changed hands yet. This trade is large or one-sided: accept it again ${timeAway(answer.waitsUntil, now)}.`
				: "Nothing has changed hands yet. Accept this offer again.",
		};
	}
	const { displayName } = offer.partner;
	return {
		traded: true,
		words:
			offer.theirItems.length > 0
				? `Trade complete. You got ${countLine(offer.theirItems)} from ${displayName}.`
				: `Trade complete. ${displayName} got your gift.`,
	};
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
