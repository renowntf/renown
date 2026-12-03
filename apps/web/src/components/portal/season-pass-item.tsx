// A season pass reward named and coloured the way TF2 names an item: its
// quality first ("Genuine Smissmas Spirit"), in the quality's colour.

import type { BattlePassReward } from "@renown/game-data";
import { battlePassRewardQuality } from "@renown/game-data";

import { QUALITY_COLORS, QUALITY_WORDS } from "../cosmetics/types";

/** "Genuine Smissmas Spirit", TF2's way of naming an item. */
export function itemName(
	reward: BattlePassReward,
	seasonOver: boolean
): string {
	// TF2 names no quality for a Unique item.
	const rewardQuality = battlePassRewardQuality(reward, seasonOver);
	const quality =
		rewardQuality === "unique" ? "" : QUALITY_WORDS[rewardQuality];
	if (!quality || reward.kind === "metal" || reward.kind === "contractReroll") {
		return reward.label;
	}
	return `${quality} ${reward.label}`;
}

/** The quality colour, as season-pass.css lifts it to read on dark slots. */
export function qualityColor(
	reward: BattlePassReward,
	seasonOver: boolean
): string {
	const quality = battlePassRewardQuality(reward, seasonOver);
	return `var(--bp-q-${quality}, ${QUALITY_COLORS[quality]})`;
}

/** A reward's full name in bold, in its quality's colour. */
export function RewardName({
	reward,
	seasonOver,
}: {
	reward: BattlePassReward;
	seasonOver: boolean;
}) {
	return (
		<b style={{ color: qualityColor(reward, seasonOver) }}>
			{itemName(reward, seasonOver)}
		</b>
	);
}
