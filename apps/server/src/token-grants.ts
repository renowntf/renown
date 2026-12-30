import { isFreelanceToken } from "@renown/game-data";
import type { Db } from "mongodb";

import { announceOnce, type RewardTaker } from "./lib/mongo-once";
import {
	type StoredTokenGrant,
	TOKEN_GRANTS,
	type TokenGrantNews,
	tokenGrantId,
} from "./token-grants-model";

// A token grant waits as a claim until its merc picks a Freelance token in
// the backpack. The token is theirs from then on:
//
// 1. the site counts it at once (site-tokens.ts);
// 2. the merc's next sync hands it to that game server, once
//    (payout-delivery.ts), which adds it to the tokens it keeps;
// 3. that server's next report holds it, and the site stops counting its own.
//
// A game server keeps a merc's tokens itself and reports all of them, so a
// token written into its report here would be gone with the next sync.

/** Tokens one sync answer may carry; the plugin pays no more than this. */
const TOKEN_GRANTS_PER_SYNC = 8;

/** The grants this merc has not picked a token for, oldest first. */
export async function readTokenClaims(
	db: Db,
	steamId: string
): Promise<string[]> {
	const waiting = await db
		.collection<StoredTokenGrant>(TOKEN_GRANTS)
		.find({ claimedAt: null, steamId })
		.sort({ createdAt: 1 })
		.toArray();
	return waiting.map((grant) => grant.grantId);
}

/**
 * Picks the token of a waiting claim. Only the first pick counts: a claim
 * sent again, or two at once, answer with the token picked first. Null when
 * the merc has no such grant.
 */
export async function claimTokenGrant(
	db: Db,
	steamId: string,
	grantId: string,
	token: string,
	now: Date
): Promise<string | null> {
	const grants = db.collection<StoredTokenGrant>(TOKEN_GRANTS);
	const _id = tokenGrantId(steamId, grantId);
	await grants.updateOne(
		{ _id, claimedAt: null },
		{ $set: { claimedAt: now, token } }
	);
	const grant = await grants.findOne({ _id });
	return grant?.token ?? null;
}

/** Hands the merc's picked tokens to the game server of this sync, each
 *  once. */
export async function strikeTokenGrants(
	db: Db,
	taker: RewardTaker,
	now: Date
): Promise<TokenGrantNews[]> {
	if (taker.hold) {
		return [];
	}
	const grants = db.collection<StoredTokenGrant>(TOKEN_GRANTS);
	const picked = await grants
		.find({
			announcedAt: null,
			claimedAt: { $ne: null },
			steamId: taker.steamId,
		})
		.sort({ claimedAt: 1 })
		.limit(TOKEN_GRANTS_PER_SYNC)
		.toArray();
	const news: TokenGrantNews[] = [];
	for (const { _id, grantId, token } of picked) {
		if (
			isFreelanceToken(token) &&
			(await announceOnce(grants, _id, now, taker))
		) {
			news.push({ id: grantId, token });
		}
	}
	return news;
}
