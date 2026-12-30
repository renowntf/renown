import { createHash, randomUUID } from "node:crypto";
import { LIVE_TRADE_INVITE_SECONDS } from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "../lib/mongo-once";
import { notifyDb } from "../notification-store";
import { driveTrade, TRADE_LINK } from "./drive-trade";
import {
	change,
	close,
	expireLive,
	idle,
	isOver,
	type LiveAnswer,
	type LiveTrade,
	withSystemLine,
} from "./live-write";
import { traderName } from "./names";
import { isOnRenown } from "./offers";
import { isOnline } from "./presence";
import { readTradeRules, whyNoTrades } from "./rules-store";
import { blockWords } from "./trade-choices";
import { giveCountBack, takeCount } from "./trade-counts";
import {
	otherSide,
	refusal,
	sideOf,
	type StoredLive,
	type StoredLiveSide,
	type StoredTrade,
	termsHash,
	type TradeRefusal,
	type TradeSide,
	tradesOf,
} from "./trade-model";
import { isOpenTrade } from "./wallet-trades";

// Live trades: both mercs at the counter. This file is about coming and
// going; what they put down and agree to is in live-table.ts.

/** A merc whose window asked nothing for this long has left the counter. */
export const PRESENT_MS = 15_000;
const SEEN_EVERY_MS = 5000;
const DOUBLE_PRESS_MS = 10_000;
/** Invites one merc can send in an hour: in all, and to the same merc. */
export const INVITES_AN_HOUR = 20;
export const INVITES_TO_ONE = 5;

const freshSide = (present: boolean, now: Date): StoredLiveSide => ({
	confirmed: false,
	present,
	ready: false,
	readyFrom: null,
	seenAt: present ? now : null,
});

/** The live trades of a merc that still run, invites too. */
export async function liveTradesOf(
	db: Db,
	steamId: string,
	now: Date
): Promise<StoredTrade[]> {
	const trades = await tradesOf(db)
		.find({
			kind: "live",
			members: steamId,
			status: { $in: ["open", "settling", "waiting"] },
		})
		.toArray();
	return trades.filter((trade) => isOpenTrade(trade, now));
}

/** Counts an invite, or says why this one is too many. */
async function countInvite(
	db: Db,
	steamId: string,
	partner: string,
	partnerName: string,
	now: Date
): Promise<TradeRefusal | null> {
	const all = `live:${steamId}`;
	if (!(await takeCount(db, all, INVITES_AN_HOUR, now))) {
		return refusal(
			"You sent a lot of invites. Wait a while before the next one.",
			429
		);
	}
	if (await takeCount(db, `${all}:${partner}`, INVITES_TO_ONE, now)) {
		return null;
	}
	await giveCountBack(db, all, now);
	return refusal(
		`You asked ${partnerName} a few times already. Send a trade offer instead.`,
		429
	);
}

/** Opens a live trade with a merc who is online, or joins theirs. */
export async function startLive(
	db: Db,
	steamId: string,
	partner: string,
	now: Date
): Promise<StoredTrade | TradeRefusal> {
	if (partner === steamId) {
		return refusal("You cannot trade with yourself.", 400);
	}
	const rules = await readTradeRules(db);
	const blocked = await whyNoTrades(db, steamId, rules, now);
	if (blocked) {
		return refusal(blocked, 403);
	}
	if (!(await isOnRenown(db, partner))) {
		return refusal("That merc is not on Renown.");
	}
	const names = {
		me: await traderName(db, steamId),
		partner: await traderName(db, partner),
	};
	const apart = await blockWords(db, steamId, partner, names.partner);
	if (apart) {
		return refusal(apart);
	}
	if (await whyNoTrades(db, partner, rules, now)) {
		return refusal(`${names.partner} cannot trade right now.`);
	}
	const mine = await liveTradesOf(db, steamId, now);
	const ours = mine.find((trade) => trade.members.includes(partner));
	if (ours) {
		if (ours.status === "waiting" && ours.b === steamId) {
			return (await joinLive(db, steamId, ours._id, now))?.trade ?? ours;
		}
		return ours;
	}
	// An invite to somebody else's counter does not stop a merc.
	if (mine.some((trade) => trade.status !== "waiting" || trade.a === steamId)) {
		return refusal("You are in a live trade already.");
	}
	const theirs = await liveTradesOf(db, partner, now);
	if (theirs.some((trade) => trade.status !== "waiting")) {
		return refusal(`${names.partner} is in another trade right now.`);
	}
	if (!(await isOnline(db, partner, now))) {
		return refusal(
			`${names.partner} is not online. Send a trade offer instead.`
		);
	}
	const terms = { a: steamId, aGives: [], b: partner, bGives: [] };
	// Pressed twice at once, it is one invite: the id names who, whom and when.
	const pressed = `l_${createHash("sha256")
		.update(
			`${steamId}\n${partner}\n${Math.floor(now.getTime() / DOUBLE_PRESS_MS)}`
		)
		.digest("base64url")
		.slice(0, 24)}`;
	const before = await tradesOf(db).findOne({ _id: pressed });
	if (before && !isOver(before)) {
		return before;
	}
	const tooMany = await countInvite(db, steamId, partner, names.partner, now);
	if (tooMany) {
		return tooMany;
	}
	const trade: StoredTrade = {
		...terms,
		_id: before ? `l_${randomUUID()}` : pressed,
		closedAt: null,
		counterOf: null,
		counteredBy: null,
		createdAt: now,
		expiresAt: new Date(now.getTime() + LIVE_TRADE_INVITE_SECONDS * 1000),
		failure: null,
		hash: termsHash(terms),
		kind: "live",
		limits: null,
		live: {
			a: freshSide(true, now),
			b: freshSide(false, now),
			chat: [],
			system: withSystemLine({}, `${names.me} is at the counter.`, now),
			termsRev: 1,
		},
		members: [steamId, partner],
		message: "",
		note: null,
		number: 0,
		phase: null,
		rev: 1,
		reversal: null,
		reverses: null,
		settlingAt: null,
		status: "waiting",
	};
	const { _id, ...fields } = trade;
	await insertOnce(tradesOf(db), _id, fields);
	await notifyDb(
		db,
		partner,
		{
			body: `${names.me} wants to trade with you now.`,
			data: { inviteId: trade._id, tradeId: trade._id },
			dedupeKey: `trade_invite:${trade._id}`,
			expiresAt: trade.expiresAt,
			kind: "trade_invite",
			link: TRADE_LINK,
		},
		now
	);
	return trade;
}

/** The live trade a merc is part of, moved on where time ran out or a swap
 * was cut short. Null for everyone else. */
export async function readLive(
	db: Db,
	steamId: string,
	id: string,
	now: Date
): Promise<StoredTrade | null> {
	const trade = await tradesOf(db).findOne({ _id: id });
	const side = trade && sideOf(trade, steamId);
	if (!(trade?.live && side)) {
		return null;
	}
	if (trade.status === "settling") {
		return await driveTrade(db, id, now);
	}
	if (isOver(trade)) {
		return trade;
	}
	if (trade.expiresAt.getTime() <= now.getTime()) {
		return await expireLive(db, trade, now);
	}
	return await markSeen(db, trade as LiveTrade, side, now);
}

/** Keeps who is at the counter. The revision moves only when that changes. */
async function markSeen(
	db: Db,
	trade: LiveTrade,
	side: TradeSide,
	now: Date
): Promise<StoredTrade> {
	const { live } = trade;
	const other = otherSide(side);
	const away =
		live[other].present &&
		now.getTime() - (live[other].seenAt?.getTime() ?? 0) > PRESENT_MS;
	const comes = trade.status === "open" && !live[side].present;
	const seen = live[side].seenAt?.getTime() ?? 0;
	if (away || comes) {
		const next: StoredLive = {
			...live,
			[other]: { ...live[other], present: live[other].present && !away },
			[side]: { ...live[side], present: true, seenAt: now },
		};
		const written = await tradesOf(db).updateOne(
			{ _id: trade._id, rev: trade.rev },
			{ $inc: { rev: 1 }, $set: { live: next } }
		);
		return written.modifiedCount === 1
			? { ...trade, live: next, rev: trade.rev + 1 }
			: trade;
	}
	if (
		now.getTime() - seen > SEEN_EVERY_MS &&
		(trade.status === "open" || side === "a")
	) {
		await tradesOf(db).updateOne(
			{ _id: trade._id, rev: trade.rev },
			{ $set: { live: { ...live, [side]: { ...live[side], seenAt: now } } } }
		);
	}
	return trade;
}

export async function joinLive(
	db: Db,
	steamId: string,
	id: string,
	now: Date
): Promise<LiveAnswer | null> {
	const rules = await readTradeRules(db);
	const blocked = await whyNoTrades(db, steamId, rules, now);
	const name = await traderName(db, steamId);
	const elsewhere = (await liveTradesOf(db, steamId, now)).some(
		(trade) => trade._id !== id && trade.status !== "waiting"
	);
	return await change(db, steamId, id, async (trade) => {
		if (trade.status === "open" || trade.a === steamId) {
			return null;
		}
		const apart = await blockWords(
			db,
			steamId,
			trade.a,
			await traderName(db, trade.a)
		);
		if (apart) {
			return refusal(apart);
		}
		if (elsewhere) {
			return refusal("You are in a live trade already.");
		}
		if (blocked) {
			return refusal(blocked, 403);
		}
		return {
			expiresAt: idle(now),
			live: {
				...trade.live,
				b: { ...trade.live.b, present: true, seenAt: now },
				system: withSystemLine(
					trade.live,
					`${name} came to the counter.`,
					now
				),
			},
			status: "open",
		};
	});
}

/** Walks away, takes an invite back or turns one down. Again is fine. */
export async function leaveLive(
	db: Db,
	steamId: string,
	id: string,
	now: Date
): Promise<LiveAnswer | null> {
	const name = await traderName(db, steamId);
	const answer = await close(db, steamId, id, now, (trade) => {
		if (trade.status === "open") {
			return {
				note: `${name} left the counter. Nothing was traded.`,
				status: "cancelled",
			};
		}
		return {
			note:
				trade.a === steamId
					? "The invite was withdrawn."
					: `${name} cannot trade right now.`,
			status: "cancelled",
		};
	});
	return answer && { refused: null, trade: answer.trade };
}
