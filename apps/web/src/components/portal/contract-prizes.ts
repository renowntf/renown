// What a contract pays, part by part, for the pictures on its slip and card
// (contract-pay.tsx, contracker-prizes.tsx): the same parts and order as its
// pay line (playlist-data.ts, rewardLine), each one a thing with its own
// picture and its own name. No markup.

import {
	type BarPayingContract,
	COSMETIC_CATALOG,
	contractBars,
	cosmeticItem,
} from "@renown/game-data";

import { parseItem } from "../cosmetics/parse-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";

/** What a contract's reward says it pays. */
export interface ContractPay {
	badge: string;
	bonusXp: number;
	cosmetic: string;
	title: string;
}

/** One thing a contract pays. */
export type ContractPrize =
	| { amount: number; kind: "xp" }
	| { amount: number; kind: "bars" }
	| { item: CosmeticItem; kind: "item" }
	/** An item the catalog does not know, by the name the contract gives. */
	| { kind: "named"; name: string; title: boolean }
	| { badge: string; kind: "medal" };

/** The catalog's title of that name: a contract names its title in words. */
function titleItem(name: string) {
	return COSMETIC_CATALOG.find(
		(entry) => entry.kind === "title" && entry.name === name
	);
}

/** The parts of a reward, with the Australium bars that come with it. */
export function rewardPrizes(
	reward: ContractPay,
	bars = 0
): readonly ContractPrize[] {
	const prizes: ContractPrize[] = [];
	if (reward.bonusXp > 0) {
		prizes.push({ amount: reward.bonusXp, kind: "xp" });
	}
	if (bars > 0) {
		prizes.push({ amount: bars, kind: "bars" });
	}
	if (reward.cosmetic) {
		// The catalog's item in the site's own shape (parse-cosmetics.ts).
		const item = parseItem(cosmeticItem(reward.cosmetic));
		prizes.push(
			item
				? { item, kind: "item" }
				: { kind: "named", name: reward.cosmetic, title: false }
		);
	}
	if (reward.title) {
		const item = parseItem(titleItem(reward.title));
		prizes.push(
			item
				? { item, kind: "item" }
				: { kind: "named", name: reward.title, title: true }
		);
	}
	if (reward.badge) {
		prizes.push({ badge: reward.badge, kind: "medal" });
	}
	return prizes;
}

/** Its XP, the bars the API credits for it, its item or title and its medal. */
export function contractPrizes(
	contract: BarPayingContract & { reward: ContractPay }
): readonly ContractPrize[] {
	return rewardPrizes(contract.reward, contractBars(contract));
}

/** A class mastery rank's pay: its XP alone. */
export function xpPrizes(xp: number): readonly ContractPrize[] {
	return xp > 0 ? [{ amount: xp, kind: "xp" }] : [];
}

/** The order a slip's stub picks its one large picture by. */
const LEAD: readonly ContractPrize["kind"][] = [
	"item",
	"named",
	"medal",
	"xp",
	"bars",
];

/** A slip's stub: the reward that leads it, and what comes along. */
export function leadPrize(prizes: readonly ContractPrize[]): {
	lead: ContractPrize | undefined;
	rest: readonly ContractPrize[];
} {
	const lead = LEAD.map((kind) =>
		prizes.find((prize) => prize.kind === kind)
	).find(Boolean);
	return { lead, rest: prizes.filter((prize) => prize !== lead) };
}