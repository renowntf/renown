"use client";

// What a contract pays, shown on its slip: the picture (a painted item icon,
// the XP cash or the badge medal) and its name in a word or two.

import { Currency3D } from "../currency-3d/currency-3d";
import { BAR_ART } from "../tf-backpack-art";
import { Medal } from "./medal";
import {
	COSMETIC_ART_KINDS,
	formatNumber,
	ITEM_ART,
	MVM_CASH_IMAGE_URL,
} from "./shared";

export interface ContractPay {
	badge: string;
	bonusXp: number;
	cosmetic: string;
	title: string;
}

/** The kind of cosmetic a contract pays, when we have painted that kind. */
function paintedCosmetic(reward: ContractPay): string {
	const cosmetic = reward.cosmetic.toLowerCase();
	return (
		COSMETIC_ART_KINDS.find((name) => cosmetic.includes(name)) ??
		(cosmetic.includes("flare") ? "flare" : "")
	);
}

/**
 * The icon of what a contract pays: XP, a cosmetic, its Australium bars
 * (`bars`, from contractBars), a badge or a title.
 */
export function rewardArt(reward: ContractPay, bars = 0): string {
	if (reward.bonusXp > 0) {
		return MVM_CASH_IMAGE_URL;
	}
	const kind = paintedCosmetic(reward);
	if (kind) {
		return `${ITEM_ART}/${kind === "flare" ? "trail" : kind}.webp`;
	}
	if (bars > 0 && !reward.badge) {
		return BAR_ART;
	}
	if (reward.title && !(reward.badge || reward.cosmetic)) {
		return `${ITEM_ART}/title.webp`;
	}
	return `${ITEM_ART}/season-pass.webp`;
}

/** The tear-off stub of a contract slip: what it pays, in a word or two. */
export function SlipPay({ reward }: { reward: ContractPay }) {
	const name =
		reward.bonusXp > 0
			? `+${formatNumber(reward.bonusXp)} XP`
			: rewardName(reward);
	if (!name) {
		return null;
	}
	return (
		<span className="rn-slip__pay rn-slip__pay--art">
			<RewardIcon reward={reward} />
			<em>{name}</em>
		</span>
	);
}

/**
 * The picture of what a contract pays: its item icon, the badge medal, or
 * the live 3D Australium bar.
 */
export function RewardIcon({
	bars = 0,
	reward,
}: {
	/** The Australium bars the contract pays. */
	bars?: number;
	reward: ContractPay;
}) {
	if (!paintedCosmetic(reward) && reward.badge && reward.bonusXp <= 0) {
		return <Medal badge={reward.badge} />;
	}
	const art = rewardArt(reward, bars);
	if (art === BAR_ART) {
		return <Currency3D className="rn-medal" />;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small local icon
		<img
			alt=""
			className="rn-medal"
			height={64}
			src={art}
			width={64}
		/>
	);
}

/** The short name under the picture: the item kind, the badge or the title. */
export function rewardName(reward: ContractPay): string {
	const kind = paintedCosmetic(reward);
	if (kind) {
		return kind === "flare" ? "Flare" : kind;
	}
	return reward.badge || reward.title;
}
