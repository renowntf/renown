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
	DEFAULT_TRADE_RULES,
	normalizeStacks,
	parseTradeGoods,
	parseTradeStacks,
	settleTrade,
	TRADE_BARS_ID,
	TRADE_MESSAGE_MAX,
	TRADE_OFFER_DAYS,
	tradeWaitHours,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { DAY, HOUR } from "./dev-mock/time";
import {
	apart,
	headGood,
	itemGood,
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
	/** A big or one-sided offer waits until here. */
	waitsUntil: number | null;
}

let offerNumber = 37;
const OFFERS: Offer[] = [];

function stack(itemId: string, count: number): TradeStack {
	return { count, itemId };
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
		waitsUntil: null,
	};
	OFFERS.unshift(offer);
	return offer;
}

addOffer(
	"example-spy",
	MOCK_USER_ID,
	[stack(headGood("robot", 2), 2)],
	[stack(headGood("giant", 0), 1)],
	"",
	16 * DAY,
	"expired"
);
addOffer(
	MOCK_USER_ID,
	"example-heavy",
	[stack(TRADE_BARS_ID, 10)],
	[stack(itemGood("australium"), 1)],
	"Worth a try.",
	5 * DAY,
	"declined"
);
addOffer(
	"example-scout",
	MOCK_USER_ID,
	[stack(headGood("robot", 1), 3)],
	[stack(TRADE_BARS_ID, 6)],
	"Three heads for six bars.",
	3 * DAY,
	"accepted"
);
addOffer(
	MOCK_USER_ID,
	"example-engie",
	[stack(headGood("robot", 0), 3)],
	[stack(headGood("giant", 1), 1)],
	"Three heads for your spare Giant one?",
	26 * HOUR
);
addOffer(
	"example-medic",
	MOCK_USER_ID,
	[],
	[stack(headGood("giant", 0), 1)],
	"Can I have your Giant head? I am one short.",
	5 * HOUR
);
addOffer(
	"example-heavy",
	MOCK_USER_ID,
	[stack(itemGood("australium"), 1), stack(headGood("boss", 0), 1)],
	[stack(TRADE_BARS_ID, 40), stack(itemGood("hat"), 1)],
	"The hat goes with my minigun. Fair?",
	2 * HOUR
);

/** Starts the wait of an offer, by the rules Renown starts on. */
function startWait(offer: Offer, from = Date.now()) {
	const hours = tradeWaitHours(DEFAULT_TRADE_RULES, offer.give, offer.get);
	offer.waitsUntil = hours > 0 ? from + hours * HOUR : null;
}

// One that still waits: the newest offer from Example Heavy is a large one.
for (const offer of OFFERS.slice(0, 1)) {
	startWait(offer, offer.createdAt);
}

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
		hash: offer.id,
		id: offer.id,
		incoming,
		message: offer.message,
		number: offer.number,
		partner: playerOf(other),
		status: offer.status,
		theirItems: incoming ? offer.give : offer.get,
		waitsUntil: offer.waitsUntil
			? new Date(offer.waitsUntil).toISOString()
			: null,
		yourItems: incoming ? offer.get : offer.give,
	};
}

/** What a side is worth in bars, for a bot. */
function worth(stacks: readonly TradeStack[]): number {
	return stacks.reduce((total, { count, itemId }) => {
		const goods = parseTradeGoods(itemId);
		if (goods?.kind === "item") {
			const { source } = goods.item;
			return total + count * (source.kind === "bars" ? source.bars : 0);
		}
		return total + count * (goods?.kind === "head" ? 2 : 1);
	}, 0);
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
			? settleTrade(from.goods, to.goods, offer.give, offer.get)
			: null;
	if (!(from && to && done)) {
		closeOffer(offer, "failed");
		return false;
	}
	from.goods = { ...done.first };
	to.goods = { ...done.second };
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
	if (apart(user, to)) {
		return refuse(
			user.blocked.has(to.id)
				? `You blocked ${to.displayName}. Unblock them first.`
				: `${to.displayName} cannot trade right now.`,
			409
		);
	}
	const give = parseTradeStacks(body.give);
	const get = parseTradeStacks(body.get);
	if (give.length + get.length === 0) {
		return refuse("Put at least one item in the offer.", 400);
	}
	const problem =
		checkTradeSide(give, user.goods) ??
		(checkTradeSide(get, to.goods) === null ? null : ("their-side" as const));
	if (problem === "their-side") {
		return refuse(`${to.displayName} no longer has all of that.`, 409);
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
	startWait(offer);
	if (to.bot && offer.waitsUntil === null) {
		botAnswers(offer);
	}
	return ok({ offer: offerFor(offer, user.id) });
}

/** Ends the open offers between two mercs: one of them blocked the other. */
export function endOffersBetween(user: Merc, other: Merc) {
	for (const offer of OFFERS) {
		if (offer.status !== "open") {
			continue;
		}
		if (offer.from === user.id && offer.to === other.id) {
			closeOffer(offer, "cancelled");
		} else if (offer.from === other.id && offer.to === user.id) {
			closeOffer(offer, "declined");
		}
	}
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
		if (offer.waitsUntil && offer.waitsUntil > Date.now()) {
			const hours = Math.ceil((offer.waitsUntil - Date.now()) / HOUR);
			return refuse(
				`This offer is large or one-sided. You can accept it in ${hours} hours.`,
				409
			);
		}
		if (!settleOffer(offer)) {
			return {
				body: {
					error: "One of you no longer has that. Nothing was traded.",
					offer: offerFor(offer, user.id),
				},
				status: 409,
			};
		}
	} else {
		return refuse("You cannot do that with this offer.", 403);
	}
	return ok({ offer: offerFor(offer, user.id) });
}
