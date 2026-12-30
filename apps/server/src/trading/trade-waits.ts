import {
	type TradeRules,
	type TradeStack,
	tradeWaitHours,
	tradeWorth,
} from "@renown/game-data";
import type { Db } from "mongodb";

// The waits of trading. All of them are in the rules Admin sets: after a
// Steam account is linked, after a new sign-in, and before a big or one-sided
// offer can be accepted. Declining, taking back and leaving never wait.

const HOUR_MS = 3_600_000;
const DAY_HOURS = 24;

/** "3 hours", "2 days": how long until `until`, rounded up. */
export function waitWords(until: Date, now: Date): string {
	const hours = Math.max(
		1,
		Math.ceil((until.getTime() - now.getTime()) / HOUR_MS)
	);
	const [count, unit] =
		hours > 2 * DAY_HOURS
			? [Math.ceil(hours / DAY_HOURS), "day"]
			: [hours, "hour"];
	return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

function dateOf(value: unknown): Date | null {
	const at =
		value instanceof Date || typeof value === "string" ? new Date(value) : null;
	return at && Number.isFinite(at.getTime()) ? at : null;
}

/** Why a merc whose Steam account was just linked has to wait, or null. An
 * account from before Renown kept that date is an old one. */
export async function steamWait(
	db: Db,
	steamId: string,
	rules: Pick<TradeRules, "steamDays">,
	now: Date
): Promise<string | null> {
	if (rules.steamDays === 0) {
		return null;
	}
	const account = await db
		.collection<{ accountId: string; createdAt?: unknown; providerId: string }>(
			"account"
		)
		.findOne({ accountId: steamId, providerId: "steam" });
	const linked = dateOf(account?.createdAt);
	if (!linked) {
		return null;
	}
	const until = new Date(
		linked.getTime() + rules.steamDays * DAY_HOURS * HOUR_MS
	);
	return until.getTime() > now.getTime()
		? `Your Steam account is new on Renown. You can trade in ${waitWords(until, now)}.`
		: null;
}

/** Why this browser has to wait after signing in, or null. */
export function signInWait(
	rules: Pick<TradeRules, "signInHours">,
	signedInAt: unknown,
	now: Date
): string | null {
	const since = dateOf(signedInAt);
	if (!since) {
		return null;
	}
	const until = new Date(since.getTime() + rules.signInHours * HOUR_MS);
	return until.getTime() > now.getTime()
		? `You signed in here a short time ago. You can trade here in ${waitWords(until, now)}.`
		: null;
}

/** Until when an offer sent now waits. Null when it can be accepted at once,
 * or when its wait starts as the other merc accepts: they give a lot too. */
export function offerWait(
	rules: TradeRules,
	gives: readonly TradeStack[],
	gets: readonly TradeStack[],
	now: Date
): Date | null {
	const hours = tradeWaitHours(rules, gives, gets);
	const theirs = tradeWorth(gets);
	const theyRisk =
		theirs >= rules.bigBars || theirs - tradeWorth(gives) >= rules.gapBars;
	return hours > 0 && !theyRisk
		? new Date(now.getTime() + hours * HOUR_MS)
		: null;
}
