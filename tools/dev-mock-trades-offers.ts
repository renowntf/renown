// Trade offers in the trading mock (see dev-mock-trades.ts): the example
// offers on the board at start, and making, answering and settling offers. A
// bot answers an offer sent to it about 12 seconds later. EXAMPLE DATA ONLY.

import type {
	TradeOffer,
	TradeOfferStatus,
	TradeStack,
} from "../packages/game-data/src/index";
import {
	checkTradeSide,
	normalizeStacks,
	parseTradeItemId,
	parseTradeStacks,
	settleTrade,
	TRADE_MESSAGE_MAX,
	TRADE_OFFER_DAYS,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import {
	MERCS,
	type Merc,
	MOCK_USER_ID,
	playerOf,
	SIDE_PROBLEMS,
} from "./dev-mock-trades-players";

interface Offer {
	closedAt: number | null;
	counterOf: string | null;
	createdAt: number;
	from: string;
	/** What `to` hands over. */
	get: readonly TradeStack[];
	/** What `from` hands over. */
	give: readonly TradeStack[];
	id: string;
	message: string;
	number: number;
	status: TradeOfferStatus;
	to: string;
}

let offerNumber = 37;
const OFFERS: Offer[] = [];

function stack(key: string, count: number): TradeStack {
	return { count, itemId: `token:${key}` };
}

function addOffer(
	from: string,
	to: string,
	give: readonly TradeStack[],
	get: readonly TradeStack[],
	message: string,
	ago: number,
	status: TradeOfferStatus = "open",
	counterOf: string | null = null
): Offer {
	offerNumber += 1;
	const offer: Offer = {
		closedAt: status === "open" ? null : Date.now() - ago / 2,
		counterOf,
		createdAt: Date.now() - ago,
		from,
		get: normalizeStacks(get),
		give: normalizeStacks(give),
		id: `offer-${offerNumber}`,
		message,
		number: offerNumber,
		status,
		to,
	};
	OFFERS.unshift(offer);
	return offer;
}

addOffer(
	"example-spy",
	MOCK_USER_ID,
	[stack("class:freelance:spy", 2)],
	[stack("class:mercenary:medic", 1)],
	"",
	16 * DAY,
	"expired"
);
addOffer(
	MOCK_USER_ID,
	"example-heavy",
	[stack("class:freelance:heavy", 4)],
	[stack("class:elite:heavy", 1)],
	"Worth a try.",
	5 * DAY,
	"declined"
);
addOffer(
	"example-scout",
	MOCK_USER_ID,
	[stack("weapon:freelance:primary", 5)],
	[stack("class:freelance:scout", 5)],
	"Scout tokens for primaries, one for one.",
	3 * DAY,
	"accepted"
);
addOffer(
	MOCK_USER_ID,
	"example-engie",
	[stack("weapon:freelance:melee", 3)],
	[stack("class:mercenary:engineer", 1)],
	"Three wrench tokens for your spare Engineer one?",
	26 * HOUR
);
addOffer(
	"example-medic",
	MOCK_USER_ID,
	[],
	[stack("class:commando:medic", 1)],
	"Can I have your Commando Medic token? I am one short of an Elite.",
	5 * HOUR
);
addOffer(
	"example-heavy",
	MOCK_USER_ID,
	[stack("weapon:mercenary:primary", 2), stack("class:mercenary:soldier", 1)],
	[stack("class:freelance:soldier", 8), stack("class:freelance:heavy", 4)],
	"Need Freelance tokens to craft up. Fair?",
	2 * HOUR
);

function expiresAt(offer: Offer): number {
	return offer.createdAt + TRADE_OFFER_DAYS * DAY;
}

function offerFor(offer: Offer, viewer: string): TradeOffer | null {
	const incoming = offer.to === viewer;
	const other = MERCS.get(incoming ? offer.from : offer.to);
	if (!(other && (incoming || offer.from === viewer))) {
		return null;
	}
	return {
		closedAt: offer.closedAt ? new Date(offer.closedAt).toISOString() : null,
		counterOf: offer.counterOf,
		createdAt: new Date(offer.createdAt).toISOString(),
		expiresAt: new Date(expiresAt(offer)).toISOString(),
		id: offer.id,
		incoming,
		message: offer.message,
		number: offer.number,
		partner: playerOf(other),
		status: offer.status,
		theirItems: incoming ? offer.give : offer.get,
		yourItems: incoming ? offer.get : offer.give,
	};
}

/** A token is worth more the higher its tier, by the crafting rates. */
function worth(stacks: readonly TradeStack[]): number {
	const rates = { commando: 200, elite: 1000, freelance: 1, mercenary: 20 };
	return stacks.reduce(
		(total, entry) =>
			total +
			entry.count *
				(rates[parseTradeItemId(entry.itemId)?.tier ?? "freelance"] ?? 1),
		0
	);
}

function closeOffer(offer: Offer, status: TradeOfferStatus) {
	offer.status = status;
	offer.closedAt = Date.now();
}

/** Swaps the items of an offer. False when a side no longer holds them. */
function settleOffer(offer: Offer): boolean {
	const from = MERCS.get(offer.from);
	const to = MERCS.get(offer.to);
	const done =
		from && to
			? settleTrade(from.tokens, to.tokens, offer.give, offer.get)
			: null;
	if (!(from && to && done)) {
		closeOffer(offer, "failed");
		return false;
	}
	from.tokens = { ...done.first };
	to.tokens = { ...done.second };
	closeOffer(offer, "accepted");
	return true;
}

/** A bot answers an offer: it takes a fair one and turns down the rest. */
function botAnswers(offer: Offer) {
	setTimeout(() => {
		if (offer.status !== "open") {
			return;
		}
		if (worth(offer.give) >= worth(offer.get)) {
			settleOffer(offer);
		} else {
			closeOffer(offer, "declined");
		}
	}, 12_000);
}

/** Every offer a merc sent or got, newest first; old open ones expire. */
export function offersOf(viewer: string): TradeOffer[] {
	return OFFERS.flatMap((offer) => {
		if (offer.status === "open" && Date.now() > expiresAt(offer)) {
			closeOffer(offer, "expired");
		}
		const view = offerFor(offer, viewer);
		return view ? [view] : [];
	});
}

export function makeOffer(
	user: Merc,
	body: Record<string, unknown>
): MockAnswer {
	const to = MERCS.get(String(body.to ?? ""));
	if (!to || to.id === user.id) {
		return refuse("That merc is not on Renown.", 404);
	}
	const give = parseTradeStacks(body.give);
	const get = parseTradeStacks(body.get);
	if (give.length + get.length === 0) {
		return refuse("Put at least one item in the offer.", 400);
	}
	const problem =
		checkTradeSide(give, user.tokens) ??
		(checkTradeSide(get, to.tokens) === null ? null : ("their-side" as const));
	if (problem === "their-side") {
		return refuse(
			`${to.displayName} no longer holds all of those tokens.`,
			409
		);
	}
	if (problem) {
		return refuse(SIDE_PROBLEMS[problem], 409);
	}
	const counterOf = typeof body.counterOf === "string" ? body.counterOf : null;
	const answered = OFFERS.find(
		(entry) =>
			entry.id === counterOf && entry.to === user.id && entry.status === "open"
	);
	if (answered) {
		closeOffer(answered, "countered");
	}
	const offer = addOffer(
		user.id,
		to.id,
		give,
		get,
		String(body.message ?? "")
			.trim()
			.slice(0, TRADE_MESSAGE_MAX),
		0,
		"open",
		answered?.id ?? null
	);
	if (to.bot) {
		botAnswers(offer);
	}
	return ok({ offer: offerFor(offer, user.id) });
}

export function answerOffer(
	user: Merc,
	id: string,
	action: string
): MockAnswer {
	const offer = OFFERS.find((entry) => entry.id === id);
	if (!(offer && (offer.to === user.id || offer.from === user.id))) {
		return refuse("That offer does not exist.", 404);
	}
	if (offer.status !== "open") {
		return refuse("That offer is closed already.", 409);
	}
	if (action === "cancel" && offer.from === user.id) {
		closeOffer(offer, "cancelled");
	} else if (action === "decline" && offer.to === user.id) {
		closeOffer(offer, "declined");
	} else if (action === "accept" && offer.to === user.id) {
		if (!settleOffer(offer)) {
			return {
				body: {
					error: "One of you no longer holds those tokens. Nothing was traded.",
					offer: offerFor(offer, user.id),
				},
				status: 409,
			};
		}
	} else {
		return refuse("You cannot do that with this offer.", 403);
	}
	return ok({ offer: offerFor(offer, user.id), tokens: user.tokens });
}
