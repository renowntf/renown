import { createHash } from "node:crypto";
import {
	normalizeStacks,
	parseTradeGoods,
	TRADE_OFFER_DAYS,
	type TradeRules,
	type TradeStack,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { readWallet } from "../bar-store";
import { insertOnce } from "../lib/mongo-once";
import { notifyDb } from "../notification-store";
import { TRADE_LINK } from "./drive-trade";
import {
	freeGoods,
	freeProblem,
	goodsProblem,
	holdGoods,
	OFFER_ID,
	receiveProblem,
} from "./holdings";
import { problemWords, traderName } from "./names";
import { nextOfferNumber, readTradeRules, whyNoTrades } from "./rules-store";
import { blockWords, readChoices } from "./trade-choices";
import { giveCountBack, takeCount } from "./trade-counts";
import {
	closing,
	isRefusal,
	refusal,
	sideOf,
	type StoredTrade,
	termsHash,
	type TradeRefusal,
	type TradeStatus,
	tradesOf,
} from "./trade-model";
import { offerWait, waitWords } from "./trade-waits";
import { offerWords } from "./trade-words";
import { dropClosedHolds, releaseHold } from "./wallet-trades";

// Trade offers. The merc who sends one has their side held until it is
// closed; the other merc's side is only asked for. Accepting is in
// accept-offer.ts.

const DAY_MS = 86_400_000;
/** Open offers one merc may have out, and offers they may send in an hour. */
export const OPEN_OFFERS_MAX = 20;
const OFFERS_AN_HOUR = 40;
export const CLOSED = "That offer is closed already.";

export interface OfferDraft {
	counterOf: string | null;
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	/** Made by the page for one press of Send: sent twice, it is one offer. */
	key: string;
	/** As typed; it is checked and cleaned here. */
	message: string;
	to: string;
}

export type OfferResult = StoredTrade | TradeRefusal | null;

/** Whether a merc has ever signed in to Renown. */
export async function isOnRenown(db: Db, steamId: string): Promise<boolean> {
	const account = await db
		.collection<{ accountId: string; providerId: string }>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	return account !== null && account !== undefined;
}

/** What is wrong with what an offer asks the other merc for. Their bars are
 * not checked: an offer must not tell how many a merc has. */
async function askProblem(
	db: Db,
	to: string,
	get: readonly TradeStack[],
	rules: TradeRules,
	now: Date,
	/** The offer this one answers. What it holds may be asked for: it closes
	 * before anybody can accept. */
	counterOf: string | null
) {
	const wrong = goodsProblem(get, rules, "b");
	if (wrong || get.length === 0) {
		return wrong;
	}
	const free = await freeGoods(db, to, await readWallet(db, to), {
		exceptTrade: counterOf ?? undefined,
		now,
		rules,
	});
	const counts = new Map(free.map((stack) => [stack.itemId, stack.count]));
	const short = normalizeStacks(get).find(
		(stack) =>
			stack.itemId !== "bars" && (counts.get(stack.itemId) ?? 0) < stack.count
	);
	return short
		? ({ code: "not-held", itemId: short.itemId, side: "b" } as const)
		: null;
}

/** Whether an offer asks for bars and for what lies in `shown` only. */
function asksInside(
	get: readonly TradeStack[],
	shown: readonly TradeStack[]
): boolean {
	const counts = new Map(
		normalizeStacks(shown).map((stack) => [stack.itemId, stack.count])
	);
	return normalizeStacks(get).every(
		({ count, itemId }) =>
			parseTradeGoods(itemId)?.kind === "bars" ||
			(counts.get(itemId) ?? 0) >= count
	);
}

/** Closes an open offer and frees what it held. False when it was not open. */
export async function closeOpen(
	db: Db,
	offer: StoredTrade,
	status: TradeStatus,
	now: Date,
	fields: Partial<StoredTrade> = {}
): Promise<boolean> {
	const closed = await tradesOf(db).updateOne(
		{ _id: offer._id, status: "open" },
		{ $inc: { rev: 1 }, $set: { ...closing(now), ...fields, status } }
	);
	if (closed.modifiedCount !== 1) {
		return false;
	}
	await releaseHold(db, offer.a, offer._id, now);
	return true;
}

/** The rest of sending an offer, safe to make again: closes the offer it
 * answers, and tells the other merc. */
async function finishSending(
	db: Db,
	offer: StoredTrade,
	now: Date
): Promise<OfferResult> {
	if (offer.status !== "open") {
		return offer;
	}
	if (offer.counterOf) {
		const answered = await tradesOf(db).findOne({ _id: offer.counterOf });
		const countered =
			answered !== null &&
			answered !== undefined &&
			(answered.counteredBy === offer._id ||
				(await closeOpen(db, answered, "countered", now, {
					counteredBy: offer._id,
				})));
		if (!countered) {
			// Accepted, taken back or countered in the meantime.
			await closeOpen(db, offer, "cancelled", now);
			return refusal(CLOSED);
		}
	}
	const name = await traderName(db, offer.a);
	const wait = offer.waitsUntil
		? ` It can be accepted in ${waitWords(offer.waitsUntil, now)}.`
		: "";
	if (wait) {
		await notifyDb(
			db,
			offer.a,
			{
				body: `You sent ${await traderName(db, offer.b)} a large or one-sided trade offer.${wait} You can take it back until then.`,
				data: { offerId: offer._id },
				dedupeKey: `trade_waits:${offer._id}`,
				expiresAt: offer.expiresAt,
				kind: "trade_offer",
				link: TRADE_LINK,
				title: "Trade offer sent",
			},
			now
		);
	}
	await notifyDb(
		db,
		offer.b,
		{
			body: `${name} ${offer.counterOf ? "answered with a counter offer" : "sent you a trade offer"}${offer.message ? `: "${offer.message}"` : "."}${wait}`,
			data: { offerId: offer._id },
			dedupeKey: `trade_offer:${offer._id}`,
			expiresAt: offer.expiresAt,
			kind: offer.counterOf ? "trade_countered" : "trade_offer",
			link: TRADE_LINK,
		},
		now
	);
	return offer;
}

export async function createOffer(
	db: Db,
	steamId: string,
	draft: OfferDraft,
	now: Date
): Promise<OfferResult> {
	const trades = tradesOf(db);
	const id = `${OFFER_ID}${createHash("sha256")
		.update(`${steamId}\n${draft.key}`)
		.digest("base64url")
		.slice(0, 24)}`;
	const sent = await trades.findOne({ _id: id });
	if (sent) {
		return await finishSending(db, sent, now);
	}
	const { to } = draft;
	if (to === steamId) {
		return refusal("You cannot trade with yourself.", 400);
	}
	const rules = await readTradeRules(db);
	const [blocked, known] = await Promise.all([
		whyNoTrades(db, steamId, rules, now),
		isOnRenown(db, to),
	]);
	if (blocked) {
		return refusal(blocked, 403);
	}
	if (!known) {
		return refusal("That merc is not on Renown.");
	}
	const names = { a: "You", b: await traderName(db, to) };
	const apart = await blockWords(db, steamId, to, names.b);
	if (apart) {
		return refusal(apart);
	}
	if (await whyNoTrades(db, to, rules, now)) {
		return refusal(`${names.b} cannot trade right now.`);
	}
	if (draft.give.length + draft.get.length === 0) {
		return refusal("Put at least one item down first.", 400);
	}
	const answered = draft.counterOf
		? await trades.findOne({ _id: draft.counterOf })
		: null;
	if (
		draft.counterOf &&
		(!(answered?.kind === "offer" && answered.status === "open") ||
			answered.a !== to ||
			answered.b !== steamId)
	) {
		return refusal(CLOSED);
	}
	const { hidesGoods } = await readChoices(db, to);
	if (hidesGoods && !asksInside(draft.get, answered?.aGives ?? [])) {
		return refusal(
			`${names.b} keeps their backpack private. Ask for bars, or for what is in an offer they sent you.`
		);
	}
	const message = await offerWords(db, steamId, draft.message, now);
	if (isRefusal(message)) {
		return message;
	}
	const give = [...normalizeStacks(draft.give)];
	const get = [...normalizeStacks(draft.get)];
	await dropClosedHolds(db, steamId, now);
	const problem =
		goodsProblem(draft.give, rules, "a") ??
		(await askProblem(db, to, draft.get, rules, now, draft.counterOf)) ??
		(await receiveProblem(db, steamId, give, get, "a")) ??
		(await freeProblem(
			db,
			{ rules, side: "a", stacks: give, steamId, tradeId: id },
			now
		)) ??
		// A private backpack is not told about here: accepting looks again.
		(hidesGoods ? null : await receiveProblem(db, to, get, give, "b"));
	const expiresAt = new Date(now.getTime() + TRADE_OFFER_DAYS * DAY_MS);
	if (problem) {
		return refusal(problemWords(problem, names));
	}
	const count = `offers:${steamId}`;
	if (!(await takeCount(db, count, OFFERS_AN_HOUR, now))) {
		return refusal(
			"You sent a lot of offers. Wait a while before the next one.",
			429
		);
	}
	const stopped = await holdGoods(
		db,
		{
			most: OPEN_OFFERS_MAX,
			rules,
			side: "a",
			stacks: give,
			steamId,
			tradeId: id,
			until: expiresAt,
		},
		now
	);
	if (stopped) {
		await giveCountBack(db, count, now);
		return stopped.code === "open-offers"
			? refusal(
					`You have ${OPEN_OFFERS_MAX} open offers. Take one back first.`,
					429
				)
			: refusal(problemWords(stopped, names));
	}
	const terms = { a: steamId, aGives: give, b: to, bGives: get };
	await insertOnce(trades, id, {
		...terms,
		closedAt: null,
		counterOf: draft.counterOf,
		counteredBy: null,
		createdAt: now,
		expiresAt,
		failure: null,
		hash: termsHash(terms),
		kind: "offer",
		limits: null,
		live: null,
		members: [steamId, to],
		message: message.text,
		note: null,
		number: await nextOfferNumber(db),
		phase: null,
		rev: 1,
		reversal: null,
		reverses: null,
		settlingAt: null,
		status: "open",
		waitsUntil: offerWait(rules, give, get, now),
	});
	const offer = await trades.findOne({ _id: id });
	return offer ? await finishSending(db, offer, now) : null;
}

/** Ends an offer nobody answered in time. */
export async function expireOffer(
	db: Db,
	offer: StoredTrade,
	now: Date
): Promise<void> {
	if (offer.expiresAt.getTime() > now.getTime()) {
		return;
	}
	await closeOpen(db, offer, "expired", now, { closedAt: offer.expiresAt });
}

/** The offer with this id, for its two mercs only. */
export async function offerOf(
	db: Db,
	steamId: string,
	id: string
): Promise<StoredTrade | null> {
	const offer = await tradesOf(db).findOne({ _id: id });
	return offer?.kind === "offer" && sideOf(offer, steamId) ? offer : null;
}

/** Takes an own offer back, or turns one down. Again is fine. */
export async function closeOffer(
	db: Db,
	steamId: string,
	id: string,
	action: "cancel" | "decline",
	now: Date
): Promise<OfferResult> {
	const offer = await offerOf(db, steamId, id);
	if (!offer) {
		return null;
	}
	if (steamId !== (action === "cancel" ? offer.a : offer.b)) {
		return refusal(
			action === "cancel"
				? "Only the merc who sent an offer can take it back."
				: "Take your own offer back instead."
		);
	}
	const status = action === "cancel" ? "cancelled" : "declined";
	const closed = await closeOpen(db, offer, status, now);
	const after = await tradesOf(db).findOne({ _id: id });
	if (!closed && after?.status !== status) {
		return refusal(CLOSED);
	}
	if (closed && action === "decline") {
		await notifyDb(
			db,
			offer.a,
			{
				body: `${await traderName(db, offer.b)} declined your trade offer.`,
				data: { offerId: id },
				dedupeKey: `trade_declined:${id}`,
				kind: "trade_declined",
				link: TRADE_LINK,
			},
			now
		);
	}
	return after ?? null;
}
