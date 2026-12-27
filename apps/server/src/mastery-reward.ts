import {
	GRAND_MASTERY_PLATE_ID,
	GRAND_MASTERY_TITLE_ID,
	isChargeMasteryId,
	MASTERY_RANKS,
	type MasteryStrike,
	masterPlateId,
	masterTitleId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "./bar-store";
import { barsReady } from "./bars-ready";

// The final reward of a class mastery track: Rank V gives the "Pyro Master"
// title and the Pyro Master nameplate, all nine give Grand Mercenary's. The
// earn rules in the cosmetics catalog (cosmetics/titles.ts, cosmetics/card.ts)
// put both in the merc's Loadout in the same sync that strikes the rank
// (cosmetics-earned.ts). Here they are also put on, so the title shows in
// game chat and the nameplate on the site at once, but only in a slot that is
// empty: a title or nameplate the merc picked is never swapped out. A charged
// robot tier's Rank V gives a title only ("Cursed Master").

/** The title item a strike's final reward is, or null for Ranks I to IV. */
export function masteryRewardTitle(strike: MasteryStrike): string | null {
	if (strike.classId === "grand") {
		return GRAND_MASTERY_TITLE_ID;
	}
	return strike.rank === MASTERY_RANKS.length
		? masterTitleId(strike.classId)
		: null;
}

/** The nameplate that comes with that title, or null for Ranks I to IV and
 * for a charged robot tier, which has none. */
export function masteryRewardPlate(strike: MasteryStrike): string | null {
	if (strike.classId === "grand") {
		return GRAND_MASTERY_PLATE_ID;
	}
	if (isChargeMasteryId(strike.classId)) {
		return null;
	}
	return strike.rank === MASTERY_RANKS.length
		? masterPlateId(strike.classId)
		: null;
}

/** Grand Mercenary's item goes on over the Master's it came with. */
function pickReward(
	items: readonly (string | null)[],
	granted: readonly string[],
	grand: string
): string | undefined {
	const given = items.filter(
		(id): id is string => id !== null && granted.includes(id)
	);
	return given.includes(grand) ? grand : given.at(0);
}

/**
 * Puts on the title and the nameplate a sync's strikes just gave, each when
 * the merc wears none. `granted` is what this sync put in the Loadout.
 * Returns the title worn, or null.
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
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	const plate = pickReward(
		strikes.map(masteryRewardPlate),
		granted,
		GRAND_MASTERY_PLATE_ID
	);
	if (plate) {
		// null also matches a wallet with no nameplate slot yet.
		await wallets.updateOne(
			{ _id: steamId, "equipped.nameplate": null, owned: plate },
			{ $set: { "equipped.nameplate": plate, updatedAt: now } }
		);
	}
	const title = pickReward(
		strikes.map(masteryRewardTitle),
		granted,
		GRAND_MASTERY_TITLE_ID
	);
	if (!title) {
		return null;
	}
	const result = await wallets.updateOne(
		{ _id: steamId, "equipped.title": null, owned: title },
		{ $set: { "equipped.title": title, updatedAt: now } }
	);
	return result.modifiedCount > 0 ? title : null;
}
