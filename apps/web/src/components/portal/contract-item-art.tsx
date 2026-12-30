"use client";

// The picture of an item a contract pays (contract-pay.tsx, which loads this
// file on demand).

import { SMISSMAS_REWARDS } from "@renown/game-data";

import type { CosmeticItem } from "../cosmetics/types";
import { ItemArt } from "./locker-view-art";
import { SmissmasRewardArt } from "./smissmas-medals";

/** An item's picture. The Smissmas frame and titles have a drawing of their
 * own, which says more than the Locker's plain slot icon. */
export function RewardItemArt({ item }: { item: CosmeticItem }) {
	const drawn = SMISSMAS_REWARDS.find(
		(reward) =>
			reward.id === item.id &&
			(reward.kind === "frame" || reward.kind === "title")
	);
	return drawn ? (
		<SmissmasRewardArt kind={drawn.kind} label={drawn.label} />
	) : (
		<ItemArt item={item} />
	);
}
