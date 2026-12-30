import { createHash } from "node:crypto";
import {
	normalizeStacks,
	TRADE_OFFER_DAYS,
	type TradeRules,
	type TradeStack,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { readWallet } from "../bar-store";
import { insertOnce } from "../lib/mongo-once";
import { notifyDb } from "../notification-store";
import { driveTrade, TRADE_LINK } from "./drive-trade";
import {
	freeGoods,
	goodsProblem,
	holdGoods,
	receiveProblem,
	swapProblem,
} from "./holdings";
import { namesOf, problemWords, traderName } from "./names";
import { nextOfferNumber, readTradeRules, whyNoTrades } from "./rules-store";
import {
	refusal,
	sideOf,
	type StoredTrade,
	termsHash,
	type TradeRefusal,
	type TradeStatus,
	tradesOf,
} from "./trade-model";
import { dropClosedHolds, releaseHold } from "./wallet-trades";

// Trade offers. The merc who sends one has their side held until it is
// closed; the other merc's side is only asked for. Accepting names the hash
// of what the merc saw, so an offer never goes through with other contents.

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Open offers one merc may have out, and offers they may send in an hour. */
export const OPEN_OFFERS_MAX = 20;
const OFFERS_AN_HOUR = 40;
const CLOSED = "That offer is closed already.";

export interface OfferDraft {
	counterOf: string | null;
	get: readonly TradeStack[];
	give: readonly TradeStack[];
	/** Made by the page for one press of Send: sent twice, it is one offer. */
	key: string;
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
	const short = get.find(
		(stack) =>
			stack.itemId !== "bars" && (counts.get(stack.itemId) ?? 0) < stack.count
	);
	return short
		? ({ code: "not-held", itemId: short.itemId, side: "b" } as const)
		: null;
}

/** Closes an open offer and frees what it held. False when it was not open. */
async function closeOpen(
	db: Db,
	offer: StoredTrade,
	status: TradeStatus,
	now: Date,
	fields: Partial<StoredTrade> = {}
): Promise<boolean> {
	const closed = await tradesOf(db).updateOne(
		{ _id: offer._id, status: "open" },
		{ $inc: { rev: 1 }, $set: { closedAt: now, ...fields, status } }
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
	await notifyDb(
		db,
		offer.b,
		{
			body: `${name} ${offer.counterOf ? "answered with a counter offer" : "sent you a trade offer"}${offer.message ? `: "${offer.message}"` : "."}`,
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
	const id = `o_${createHash("sha256")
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
	if (await whyNoTrades(db, to, rules, now)) {
		return refusal(`${names.b} cannot trade right now.`);
	}
	if (draft.give.length + draft.get.length === 0) {
		return refusal("Put at least one item down first.", 400);
	}
	if (draft.counterOf) {
		const answered = await trades.findOne({ _id: draft.counterOf });
		if (
			!(answered?.kind === "offer" && answered.status === "open") ||
			answered.a !== to ||
			answered.b !== steamId
		) {
			return refusal(CLOSED);
		}
	}
	const [open, lately] = await Promise.all([
		trades.countDocuments({ a: steamId, kind: "offer", status: "open" }),
		trades.countDocuments({
			a: steamId,
			createdAt: { $gt: new Date(now.getTime() - HOUR_MS) },
			kind: "offer",
		}),
	]);
	if (open >= OPEN_OFFERS_MAX || lately >= OFFERS_AN_HOUR) {
		return refusal(
			open >= OPEN_OFFERS_MAX
				? `You have ${OPEN_OFFERS_MAX} open offers. Take one back first.`
				: "You sent a lot of offers. Wait a while before the next one.",
			429
		);
	}
	const give = [...normalizeStacks(draft.give)];
	const get = [...normalizeStacks(draft.get)];
	await dropClosedHolds(db, steamId, now);
	const problem =
		goodsProblem(draft.give, rules, "a") ??
		(await askProblem(db, to, draft.get, rules, now, draft.counterOf)) ??
		(await receiveProblem(db, steamId, give, get, "a")) ??
		(await receiveProblem(db, to, get, give, "b"));
	const expiresAt = new Date(now.getTime() + TRADE_OFFER_DAYS * DAY_MS);
	const stopped =
		problem ??
		(give.length > 0
			? await holdGoods(
					db,
					{ rules, side: "a", stacks: give, steamId, tradeId: id, until: expiresAt },
					now
				)
			: null);
	if (stopped) {
		return refusal(problemWords(stopped, names));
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
		message: draft.message,
		note: null,
		number: await nextOfferNumber(db),
		phase: null,
		rev: 1,
		reversal: null,
		reverses: null,
		settlingAt: null,
		status: "open",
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

async function offerOf(
	db: Db,
	steamId: string,
	id: string
): Promise<StoredTrade | null> {
	const offer = await tradesOf(db).findOne({ _id: id });
	return offer?.kind === "offer" && sideOf(offer, steamId) ? offer : null;
}

/** Accepts an offer and makes the swap. Null when the merc has no such offer. */
export async function acceptOffer(
	db: Db,
	steamId: string,
	id: string,
	hash: string,
	now: Date
): Promise<OfferResult> {
	const offer = await offerOf(db, steamId, id);
	if (!offer) {
		return null;
	}
	if (offer.b !== steamId) {
		return refusal("Only the other merc can accept your offer.");
	}
	if (offer.hash !== hash) {
		return refusal("That is not what this offer says now. Look at it again.");
	}
	if (offer.status === "open") {
		if (offer.expiresAt.getTime() <= now.getTime()) {
			await expireOffer(db, offer, now);
			return refusal("That offer has expired.");
		}
		const names = { ...(await namesOf(db, offer)), b: "You" };
		const rules = await readTradeRules(db);
		const blocked = await whyNoTrades(db, steamId, rules, now);
		if (blocked) {
			return refusal(blocked, 403);
		}
		if (await whyNoTrades(db, offer.a, rules, now)) {
			return refusal(`${names.a} cannot trade right now.`);
		}
		const problem = await swapProblem(db, offer, rules, now);
		if (problem) {
			return refusal(problemWords(problem, names));
		}
		// Agreed: from here the swap is made or undone, never left half.
		await tradesOf(db).updateOne(
			{ _id: id, hash, status: "open" },
			{
				$inc: { rev: 1 },
				$set: {
					limits: {
						dailyBars: rules.dailyBars,
						dailyTrades: rules.dailyTrades,
					},
					phase: "take",
					settlingAt: now,
					status: "settling",
				},
			}
		);
	}
	const done = await driveTrade(db, id, now);
	if (done?.status === "accepted") {
		return done;
	}
	return refusal(done?.status === "failed" ? (done.note ?? CLOSED) : CLOSED);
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

