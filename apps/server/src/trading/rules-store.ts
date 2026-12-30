import { parseTradeRules, type TradeRules } from "@renown/game-data";
import type { Db } from "mongodb";

import { upsertOnce } from "../lib/mongo-once";
import { BANS, inForce } from "../staff-ban-store";
import { userOfSteamId } from "../staff-users";
import { TRADE_RULES } from "./trade-model";

// The rules Admin sets for trades (one document, `rules`), who may trade,
// and the running number of offers (`offers`).

const RUN_SESSIONS = "renown_run_sessions";

interface StoredRules {
	_id: string;
	by?: { id: string; name: string };
	n?: number;
	rules?: unknown;
	updatedAt?: Date;
}

export async function readTradeRules(db: Db): Promise<TradeRules> {
	const doc = await db
		.collection<StoredRules>(TRADE_RULES)
		.findOne({ _id: "rules" });
	return parseTradeRules(doc?.rules);
}

export async function saveTradeRules(
	db: Db,
	rules: TradeRules,
	by: { id: string; name: string },
	now: Date
): Promise<TradeRules> {
	const saved = parseTradeRules(rules);
	await upsertOnce(() =>
		db.collection<StoredRules>(TRADE_RULES).updateOne(
			{ _id: "rules" },
			{
				$set: {
					by: { id: by.id, name: by.name },
					rules: saved,
					updatedAt: now,
				},
			},
			{ upsert: true }
		)
	);
	return saved;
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
	if (await isBanned(db, steamId, now)) {
		return "You are banned, so you cannot trade.";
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
