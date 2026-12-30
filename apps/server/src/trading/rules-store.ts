import {
	parseTradeRules,
	staffRoleOf,
	type TradeRules,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import { BANS, inForce } from "../staff-ban-store";
import { userOfSteamId } from "../staff-users";
import type { StoredRules } from "./rules-log";
import { TRADE_RULES } from "./trade-model";
import { steamWait } from "./trade-waits";
import { tradingForStaff } from "./trading-open";

// Reading the rules Admin sets for trades (one document, `rules`; rules-log.ts
// writes it), who may trade, and the running number of offers (`offers`).

const RUN_SESSIONS = "renown_run_sessions";

export async function readTradeRules(db: Db): Promise<TradeRules> {
	const doc = await db
		.collection<StoredRules>(TRADE_RULES)
		.findOne({ _id: "rules" });
	return parseTradeRules(doc?.rules);
}

/** Offer No. 1, 2, 3 and so on. A number may be left out, never used twice. */
export async function nextOfferNumber(db: Db): Promise<number> {
	const doc = await upsertOnce(() =>
		db
			.collection<StoredRules>(TRADE_RULES)
			.findOneAndUpdate(
				{ _id: "offers" },
				{ $inc: { n: 1 } },
				{ returnDocument: "after", upsert: true }
			)
	);
	return doc?.n ?? 0;
}

async function isBanned(db: Db, steamId: string, now: Date): Promise<boolean> {
	const [ban, user] = await Promise.all([
		db.collection<{ expiresAt: unknown; steamId: string }>(BANS).findOne({
			steamId,
		}),
		userOfSteamId(db, steamId),
	]);
	return (
		(ban !== null && ban !== undefined && inForce(ban.expiresAt, now)) ||
		(user?.banned === true && inForce(user.banExpires, now))
	);
}

/** Why a merc cannot trade, in words for that merc, or null when they can. */
export async function whyNoTrades(
	db: Db,
	steamId: string,
	rules: TradeRules,
	now: Date
): Promise<string | null> {
	if (!(rules.bars || rules.heads || rules.items)) {
		return "Trading is closed right now. Your open offers are kept.";
	}
	if (
		tradingForStaff() &&
		!staffRoleOf((await userOfSteamId(db, steamId))?.role)
	) {
		return "Only staff can trade right now.";
	}
	if (await isBanned(db, steamId, now)) {
		return "You are banned, so you cannot trade.";
	}
	const waits = await steamWait(db, steamId, rules, now);
	if (waits) {
		return waits;
	}
	if (rules.missions === 0) {
		return null;
	}
	const cleared = await db
		.collection(RUN_SESSIONS)
		.countDocuments({ completed: true, steamId });
	return cleared >= rules.missions
		? null
		: `Clear ${rules.missions} ${rules.missions === 1 ? "mission" : "missions"} to open the trading post. You have cleared ${cleared}.`;
}
