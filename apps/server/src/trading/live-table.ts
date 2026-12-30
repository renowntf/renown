import {
	normalizeStacks,
	sameStacks,
	TRADE_READY_LOCK_MS,
	type TradeStack,
	tradeWaitHours,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { driveTrade } from "./drive-trade";
import {
	freeProblem,
	goodsProblem,
	holdGoods,
	limitsNow,
	receiveProblem,
	swapProblem,
} from "./holdings";
import {
	change,
	idle,
	isOver,
	line,
	type LiveAnswer,
	type LiveTrade,
	OVER,
	withSystemLine,
} from "./live-write";
import { namesOf, problemWords, type TradeNames, traderName } from "./names";
import { readTradeRules, whyNoTrades } from "./rules-store";
import { readChoices } from "./trade-choices";
import { takeCount } from "./trade-counts";
import {
	givesOf,
	isRefusal,
	otherSide,
	refusal,
	sideOf,
	type StoredLive,
	termsHash,
	tradesOf,
} from "./trade-model";
import { chatWords } from "./trade-words";
import { dropClosedHolds, isOpenTrade, releaseHold } from "./wallet-trades";

// What the two mercs do at the counter: put things down, talk, say Ready and
// make the trade. A change of the items takes back Ready and Make trade of
// both, and Ready and Make trade name the revision the merc saw, so nobody
// agrees to anything else than what is on their screen.

const CHAT_BURST = 5;
const CHAT_BURST_MS = 10_000;
/** Lines one merc can say in one trade. None of them is ever dropped. */
export const CHAT_LINES_MAX = 100;
/** Changes of the items one merc can make in an hour. */
export const CHANGES_AN_HOUR = 300;
const CHANGED = "The trade changed. Check both sides again.";
const EMPTY = "Put at least one item down first.";
const TOO_LARGE =
	"This trade is large or one-sided. Send it as a trade offer instead.";

/** Puts what one side gives down. Both have to say Ready again after it. */
export async function putItems(
	db: Db,
	steamId: string,
	id: string,
	items: readonly TradeStack[],
	now: Date
): Promise<LiveAnswer | null> {
	const trade = await tradesOf(db).findOne({ _id: id });
	const side = trade && sideOf(trade, steamId);
	if (!(trade?.live && side)) {
		return null;
	}
	if (isOver(trade)) {
		return { refused: refusal(OVER), trade };
	}
	if (trade.status === "waiting" && side === "b") {
		return { refused: refusal("Come to the counter first."), trade };
	}
	const names: TradeNames = {
		...(await namesOf(db, trade)),
		[side]: "You",
	};
	const rules = await readTradeRules(db);
	const stacks = [...normalizeStacks(items)];
	if (sameStacks(givesOf(trade, side), stacks)) {
		return { refused: null, trade };
	}
	if (!(await takeCount(db, `items:${steamId}`, CHANGES_AN_HOUR, now))) {
		return {
			refused: refusal("You changed your side very often. Wait a while.", 429),
			trade,
		};
	}
	await dropClosedHolds(db, steamId, now);
	const partner = otherSide(side);
	const { hidesGoods } = await readChoices(db, trade[partner]);
	const put = { rules, side, stacks, steamId, tradeId: id };
	const problem =
		goodsProblem(items, rules, side) ??
		(await freeProblem(db, put, now)) ??
		// A private backpack is not told about here: Make trade looks again.
		(hidesGoods
			? null
			: await receiveProblem(
					db,
					trade[partner],
					givesOf(trade, partner),
					stacks,
					partner
				)) ??
		(await holdGoods(
			db,
			{
				...put,
				// Dropped when the trade closes; this is for one that never does.
				until: new Date(now.getTime() + 86_400_000),
			},
			now
		));
	if (problem) {
		return { refused: refusal(problemWords(problem, names)), trade };
	}
	const name = await traderName(db, steamId);
	const answer = await change(db, steamId, id, async (current) => {
		if (sameStacks(givesOf(current, side), stacks)) {
			return null;
		}
		const next = {
			...current,
			[side === "a" ? "aGives" : "bGives"]: stacks,
		};
		const other = otherSide(side);
		const { live } = current;
		return {
			aGives: next.aGives,
			bGives: next.bGives,
			expiresAt: current.status === "open" ? idle(now) : current.expiresAt,
			hash: termsHash(next),
			live: {
				...live,
				[other]: {
					...live[other],
					confirmed: false,
					ready: false,
					readyFrom: new Date(now.getTime() + TRADE_READY_LOCK_MS),
				},
				[side]: { ...live[side], confirmed: false, ready: false },
				system: withSystemLine(live, `${name} changed their side.`, now),
				termsRev: current.rev + 1,
			},
		};
	});
	if (answer?.refused && !isOpenTrade(answer.trade, now)) {
		// Closed or finished while the goods were being held.
		await releaseHold(db, steamId, id, now);
	}
	return answer;
}

export async function sayLive(
	db: Db,
	steamId: string,
	id: string,
	text: string,
	now: Date
): Promise<LiveAnswer | null> {
	const words = await chatWords(db, steamId, text, now);
	return await change(db, steamId, id, async (trade) => {
		if (isRefusal(words)) {
			return words;
		}
		const mine = trade.live.chat.filter((said) => said.by === steamId);
		if (mine.length >= CHAT_LINES_MAX) {
			return refusal("You have said a lot in this trade. No more lines.", 429);
		}
		const lately = mine.filter(
			(said) => now.getTime() - said.at.getTime() < CHAT_BURST_MS
		);
		if (lately.length >= CHAT_BURST) {
			return refusal("Slow down a little.", 429);
		}
		return {
			expiresAt: trade.status === "open" ? idle(now) : trade.expiresAt,
			live: {
				...trade.live,
				chat: [...trade.live.chat, line(words.text, steamId, now)],
			},
		};
	});
}

/** Whether a merc looks at the items as they are now. */
function sawTerms(trade: LiveTrade, rev: number): boolean {
	return rev >= trade.live.termsRev && rev <= trade.rev;
}

export async function setReady(
	db: Db,
	steamId: string,
	id: string,
	ready: boolean,
	rev: number,
	now: Date
): Promise<LiveAnswer | null> {
	const rules = await readTradeRules(db);
	return await change(db, steamId, id, async (trade) => {
		const side = sideOf(trade, steamId);
		if (!side || trade.live[side].ready === ready) {
			return null;
		}
		const { live } = trade;
		const other = otherSide(side);
		if (!ready) {
			return {
				live: {
					...live,
					[other]: { ...live[other], confirmed: false },
					[side]: { ...live[side], confirmed: false, ready: false },
				},
			};
		}
		if (trade.status !== "open") {
			return refusal("The other merc is not at the counter yet.");
		}
		if (!sawTerms(trade, rev)) {
			return refusal(CHANGED);
		}
		if ((live[side].readyFrom?.getTime() ?? 0) > now.getTime()) {
			return refusal("The other side just changed. Look at it first.");
		}
		if (trade.aGives.length + trade.bGives.length === 0) {
			return refusal(EMPTY);
		}
		if (tradeWaitHours(rules, trade.aGives, trade.bGives) > 0) {
			return refusal(TOO_LARGE);
		}
		return {
			expiresAt: idle(now),
			live: { ...live, [side]: { ...live[side], ready: true } },
		};
	});
}

/** Make trade. The second merc to press it makes the swap. */
export async function confirmLive(
	db: Db,
	steamId: string,
	id: string,
	rev: number,
	now: Date
): Promise<LiveAnswer | null> {
	const rules = await readTradeRules(db);
	const answer = await change(db, steamId, id, async (trade) => {
		const side = sideOf(trade, steamId);
		if (!side) {
			return null;
		}
		const { live } = trade;
		const other = otherSide(side);
		if (!sawTerms(trade, rev)) {
			return refusal(CHANGED);
		}
		if (!(live.a.ready && live.b.ready)) {
			return refusal("Both of you must be ready first.");
		}
		if (live[side].confirmed) {
			return null;
		}
		const names: TradeNames = { ...(await namesOf(db, trade)), [side]: "You" };
		for (const merc of ["a", "b"] as const) {
			const blocked = await whyNoTrades(db, trade[merc], rules, now);
			if (blocked) {
				return refusal(
					merc === side ? blocked : `${names[merc]} cannot trade right now.`,
					403
				);
			}
		}
		if (tradeWaitHours(rules, trade.aGives, trade.bGives) > 0) {
			return refusal(TOO_LARGE);
		}
		const problem = await swapProblem(db, trade, rules, now);
		if (problem) {
			return refusal(problemWords(problem, names));
		}
		const agreed: StoredLive = {
			...live,
			[side]: { ...live[side], confirmed: true },
		};
		if (!live[other].confirmed) {
			return { expiresAt: idle(now), live: agreed };
		}
		return {
			limits: limitsNow(trade, rules, now),
			live: agreed,
			phase: "take",
			settlingAt: now,
			status: "settling",
		};
	});
	if (answer?.trade.status === "settling") {
		const done = await driveTrade(db, id, now);
		return { refused: null, trade: done ?? answer.trade };
	}
	// Pressed again after the swap: the answer is the finished trade.
	return answer?.trade.status === "complete"
		? { refused: null, trade: answer.trade }
		: answer;
}
