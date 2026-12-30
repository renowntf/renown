// Types and pure helpers of the trading post (trading.tsx): which desk is
// open, and how the offers sort into their three boxes.

import type {
	TradeOffer,
	TradePartner,
	TradePlayer,
	TradeStack,
} from "@renown/game-data";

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

/** What the desk is once a trade link is answered. What is already open stays:
 * the merc may be writing there. */
export function openFromLink(current: Desk | null, partner: TradePlayer): Desk {
	return current ?? { counter: null, kind: "offer", partner };
}

/** The last answer of the list of mercs, and why there is none. */
export interface PartnerLook {
	partners: readonly TradePartner[] | null;
	problem: string | null;
}

/** A failed look keeps the last list. It is said out loud, unless the same
 * list was already read and this was only its refresh. */
export function afterFailedLook(
	current: PartnerLook,
	words: string,
	refresh: boolean
): PartnerLook {
	return refresh ? current : { ...current, problem: words };
}

/** Ends what was going on for this one. The answer to one offer leaves the
 * question of another alone. */
export function doneWith(id: string) {
	return (current: string | null) => (current === id ? null : current);
}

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
