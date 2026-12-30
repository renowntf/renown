// What the API answers with: players, offers, live trades and the board.

import type { TradeStack } from "./stacks";

/** Another merc, as the trading post shows them. */
export interface TradePlayer {
	avatarUrl: string | null;
	displayName: string;
	id: string;
	/** On the site in the last minute or so, or in a match. */
	online: boolean;
	seasonLevel: number | null;
}

/** Where a merc you can trade with comes from. */
export type TradePartnerSource = "friend" | "search" | "squad";

export interface TradePartner extends TradePlayer {
	source: TradePartnerSource;
}

export type TradeOfferStatus =
	| "accepted"
	| "cancelled"
	| "countered"
	| "declined"
	| "expired"
	/** Accepted, but one side no longer held its items. Nothing moved. */
	| "failed"
	| "open";

/** One trade offer, told from the side of the merc who asks for it. */
export interface TradeOffer {
	closedAt: string | null;
	/** The offer this one answers, when it is a counter offer. */
	counterOf: string | null;
	createdAt: string;
	expiresAt: string;
	/** Names what is in the offer. Accept sends it back, and is refused when
	 * the API has something else. */
	hash: string;
	id: string;
	/** True when the other merc sent it to you. */
	incoming: boolean;
	message: string;
	/** Counts up for every offer made on Renown: "Offer No. 0042". */
	number: number;
	partner: TradePlayer;
	status: TradeOfferStatus;
	/** What the other merc hands over. */
	theirItems: readonly TradeStack[];
	/** A big or one-sided offer can be accepted from here on. */
	waitsUntil: string | null;
	/** What you hand over. */
	yourItems: readonly TradeStack[];
}

export interface LiveTradeSide {
	/** Pressed Make trade. Only possible while both sides are ready. */
	confirmed: boolean;
	items: readonly TradeStack[];
	/** At the counter right now. */
	present: boolean;
	ready: boolean;
}

export interface LiveTradeLine {
	at: string;
	id: string;
	mine: boolean;
	/** A line the counter wrote: "Example Heavy added 2 items". */
	system: boolean;
	text: string;
}

export type LiveTradeStatus =
	| "cancelled"
	| "complete"
	| "expired"
	| "failed"
	/** Both mercs are at the counter. */
	| "open"
	/** The other merc has not answered the invite yet. */
	| "waiting";

/** A live trade, told from your side. */
export interface LiveTrade {
	chat: readonly LiveTradeLine[];
	closedAt: string | null;
	id: string;
	/** Why it ended, in words for the player. */
	note: string | null;
	partner: TradePlayer;
	/** Goes up with every change. Ready and Make trade name the revision the
	 * merc saw, and are refused when it is no longer the latest. */
	rev: number;
	startedAt: string;
	status: LiveTradeStatus;
	them: LiveTradeSide;
	you: LiveTradeSide;
}

export interface LiveTradeInvite {
	expiresAt: string;
	id: string;
	partner: TradePlayer;
}

/** GET /api/renown/trades: everything the trading post opens with. */
export interface TradeBoard {
	/** Why this merc cannot trade yet, in words for the player. */
	blockedReason: string | null;
	/** Mercs you blocked: no offers or invites either way. */
	blocks: readonly TradePlayer[];
	/** You keep others from looking into your backpack. */
	hidesGoods: boolean;
	/** More offers closed in the last 30 days than `offers` has. */
	historyCut: boolean;
	/** What you hold that can be traded. */
	inventory: readonly TradeStack[];
	/** Live trades you are invited to. */
	invites: readonly LiveTradeInvite[];
	/** A live trade you are in. */
	liveId: string | null;
	/** Every open offer and the last closed ones of 30 days, newest first. */
	offers: readonly TradeOffer[];
	/** Your id: the end of your trade link. */
	playerId: string;
}

/** GET /api/renown/trades/inventory/:id: what another merc can trade. */
export interface TradeInventory {
	/** That merc keeps their backpack private. */
	hidden: boolean;
	items: readonly TradeStack[];
	player: TradePlayer | null;
}
