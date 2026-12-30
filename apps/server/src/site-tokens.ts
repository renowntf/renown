import type { Db } from "mongodb";

import { PAYOUT_DELIVERIES } from "./payout-delivery-model";
import { type StoredTokenGrant, TOKEN_GRANTS } from "./token-grants-model";

// A token a merc picked on the site is in their backpack at once. The game
// server they next play on adds it to the tokens it keeps, so it may be
// counted here only until that server's report holds it (as site-xp.ts does
// for XP):
//
// - a token no server has taken yet is in no report;
// - a server takes it with the answer to a sync and says so with a later one,
//   which reports the token too. Until then its delivery is open
//   (payout-delivery.ts) and the token still counts here.

/** Each merc's tokens from the site that no game server's report holds yet,
 *  by inventory key. Mercs without one are left out. */
export async function readSiteTokens(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, Record<string, number>>> {
	const held = new Map<string, Record<string, number>>();
	if (steamIds.length === 0) {
		return held;
	}
	const who = { steamId: { $in: [...steamIds] } };
	const picked = await db
		.collection<StoredTokenGrant>(TOKEN_GRANTS)
		.find({ ...who, claimedAt: { $ne: null } })
		.toArray();
	if (picked.length === 0) {
		return held;
	}
	const open = await db
		.collection<{ _id: string }>(PAYOUT_DELIVERIES)
		.find(who)
		.toArray();
	const onTheWay = new Set(open.map((delivery) => delivery._id));
	for (const { announcedAt, deliveryId, steamId, token } of picked) {
		const delivery = deliveryId?.split(":")[0] ?? "";
		if (token && (!announcedAt || onTheWay.has(delivery))) {
			const tokens = held.get(steamId) ?? {};
			tokens[token] = (tokens[token] ?? 0) + 1;
			held.set(steamId, tokens);
		}
	}
	return held;
}
