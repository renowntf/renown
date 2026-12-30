import { type TradeRules, tradeWaitHours } from "@renown/game-data";
import type { Db } from "mongodb";

import { notifyDb } from "../notification-store";
import { driveTrade, TRADE_LINK } from "./drive-trade";
import { limitsNow, swapProblem } from "./holdings";
import { namesOf, problemWords, type TradeNames } from "./names";
import { CLOSED, expireOffer, offerOf, type OfferResult } from "./offers";
import { readTradeRules, whyNoTrades } from "./rules-store";
import { blockWords } from "./trade-choices";
import { refusal, type StoredTrade, tradesOf } from "./trade-model";
import { waitWords } from "./trade-waits";

// Accepting an offer. It names the hash of what the merc saw, so an offer
// never goes through with other contents.
//
// A big or one-sided offer waits. When only the sender gives a lot, the wait
// starts as it is sent. When the merc who accepts does, it starts with their
// first Accept: both mercs are told, either can still end the offer, and the
// second Accept, after the wait, makes the swap.

const HOUR_MS = 3_600_000;

/** Starts the wait of an open offer, once, and tells both mercs. */
async function startWait(
	db: Db,
	offer: StoredTrade,
	names: TradeNames,
	hours: number,
	now: Date
): Promise<OfferResult> {
	const waitsUntil = new Date(now.getTime() + hours * HOUR_MS);
	if (waitsUntil.getTime() >= offer.expiresAt.getTime()) {
		return refusal(
			"This offer ends before its wait is over. Ask for a new one."
		);
	}
	const begun = await tradesOf(db).updateOne(
		{ _id: offer._id, hash: offer.hash, status: "open", waitsUntil: null },
		{ $inc: { rev: 1 }, $set: { waitsUntil } }
	);
	if (begun.modifiedCount === 1) {
		const wait = waitWords(waitsUntil, now);
		const notices = [
			[
				offer.b,
				`You want to accept a large or one-sided trade offer from ${names.a}. Accept it again in ${wait}, or decline it.`,
			],
			[
				offer.a,
				`${names.b} wants to accept your trade offer. It is large or one-sided, so it can go through in ${wait}. You can take it back until then.`,
			],
		] as const;
		for (const [steamId, body] of notices) {
			await notifyDb(
				db,
				steamId,
				{
					body,
					data: { offerId: offer._id },
					dedupeKey: `trade_accept_waits:${offer._id}`,
					expiresAt: offer.expiresAt,
					kind: "trade_offer",
					link: TRADE_LINK,
					title: "Trade offer waits",
				},
				now
			);
		}
	}
	return (await tradesOf(db).findOne({ _id: offer._id })) ?? null;
}

/** What keeps an open offer from going through now, or null. An offer whose
 * wait just began is answered as it is. */
async function notYet(
	db: Db,
	offer: StoredTrade,
	rules: TradeRules,
	now: Date
): Promise<OfferResult> {
	const names = await namesOf(db, offer);
	const seen = { ...names, b: "You" };
	const apart = await blockWords(db, offer.b, offer.a, names.a);
	if (apart) {
		return refusal(apart);
	}
	const blocked = await whyNoTrades(db, offer.b, rules, now);
	if (blocked) {
		return refusal(blocked, 403);
	}
	if (await whyNoTrades(db, offer.a, rules, now)) {
		return refusal(`${names.a} cannot trade right now.`);
	}
	const problem = await swapProblem(db, offer, rules, now);
	if (problem && problem.code !== "gave-much") {
		return refusal(problemWords(problem, seen));
	}
	if (offer.waitsUntil) {
		return offer.waitsUntil.getTime() > now.getTime()
			? refusal(
					`This offer is large or one-sided. You can accept it in ${waitWords(offer.waitsUntil, now)}.`
				)
			: null;
	}
	const hours = problem
		? rules.waitHours
		: tradeWaitHours(rules, offer.aGives, offer.bGives);
	return hours > 0 ? await startWait(db, offer, names, hours, now) : null;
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
		const rules = await readTradeRules(db);
		const later = await notYet(db, offer, rules, now);
		if (later) {
			return later;
		}
		// Agreed: from here the swap is made or undone, never left half.
		await tradesOf(db).updateOne(
			{ _id: id, hash, status: "open" },
			{
				$inc: { rev: 1 },
				$set: {
					limits: limitsNow(offer, rules, now),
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
