import {
	GRAND_MASTERY_TITLE_ID,
	MASTERY_RANKS,
	type MasteryStrike,
	masterTitleId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "./bar-store";
import { barsReady } from "./bars-ready";

// The final reward of a class mastery track: Rank V gives the "Pyro Master"
// title, all nine give "Grand Mercenary". The earn rules in the cosmetics
// catalog (cosmetics/titles.ts) put the title in the merc's Locker in the
// same sync that strikes the rank (cosmetics-earned.ts). Here it is also put
// on, so it shows in game chat at once, but only when no title is worn: a
// title the merc picked is never swapped out.

/** The title item a strike's final reward is, or null for Ranks I to IV. */
export function masteryRewardTitle(strike: MasteryStrike): string | null {
	if (strike.classId === "grand") {
		return GRAND_MASTERY_TITLE_ID;
	}
	return strike.rank === MASTERY_RANKS.length
		? masterTitleId(strike.classId)
		: null;
}

/**
 * Puts on the title a sync's strikes just gave, when the merc wears none.
 * `granted` is what this sync put in the Locker. Grand Mercenary goes first.
 * Returns the item worn, or null.
 */
export async function wearMasteryReward(
	db: Db,
	steamId: string,
	strikes: readonly MasteryStrike[],
	granted: readonly string[],
	now: Date
): Promise<string | null> {
	if (!barsReady()) {
		return null;
	}
	const titles = strikes
		.map(masteryRewardTitle)
		.filter((id): id is string => id !== null && granted.includes(id));
	// Grand Mercenary goes on over the Master title it came with.
	const title = titles.includes(GRAND_MASTERY_TITLE_ID)
		? GRAND_MASTERY_TITLE_ID
		: titles.at(0);
	if (!title) {
		return null;
	}
	// null also matches a wallet with no title slot yet.
	const result = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.updateOne(
			{ _id: steamId, "equipped.title": null, owned: title },
			{ $set: { "equipped.title": title, updatedAt: now } }
		);
	return result.modifiedCount > 0 ? title : null;
}
