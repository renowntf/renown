// What a contract pays, part by part, for the reward box on its card
// (contracker-prizes.tsx): the same parts and order as its pay line
// (playlist-data.ts, rewardLine), each one a thing with its own picture.
// No markup.

import {
	type BarPayingContract,
	contractBars,
	cosmeticItem,
} from "@renown/game-data";

import { parseItem } from "../cosmetics/parse-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";

/** One thing a contract pays. */
export type ContractPrize =
	| { amount: number; kind: "xp" }
	| { amount: number; kind: "bars" }
	| { item: CosmeticItem; kind: "item" }
	| { badge: string; kind: "medal" };

/** Its XP, the bars the API credits for it, a catalog item and its medal. */
export function contractPrizes(
	contract: BarPayingContract & {
		reward: { badge: string; bonusXp: number; cosmetic: string };
	}
): readonly ContractPrize[] {
	const { reward } = contract;
	const bars = contractBars(contract);
	// The catalog's item in the site's own shape (parse-cosmetics.ts).
	const item = parseItem(cosmeticItem(reward.cosmetic));
	const prizes: ContractPrize[] = [];
	if (reward.bonusXp > 0) {
		prizes.push({ amount: reward.bonusXp, kind: "xp" });
	}
	if (bars > 0) {
		prizes.push({ amount: bars, kind: "bars" });
	}
	if (item) {
		prizes.push({ item, kind: "item" });
	}
	if (reward.badge) {
		prizes.push({ badge: reward.badge, kind: "medal" });
	}
	return prizes;
}

/** A class mastery rank's pay: its XP alone. */
export function xpPrizes(xp: number): readonly ContractPrize[] {
	return xp > 0 ? [{ amount: xp, kind: "xp" }] : [];
}
