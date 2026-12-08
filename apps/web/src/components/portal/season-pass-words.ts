// The season pass sheet's words: dates, a cell's state, and the lines under
// a picked reward.

import type { BattlePassReward } from "@renown/game-data";

import type { RewardState } from "../season-pass-view";

export const PLUS_NOTE = "Comes with Renown Plus, not on sale yet";

export const STATE_WORDS: Readonly<Record<RewardState, string>> = {
	claimed: "Claimed",
	earned: "Claim",
	locked: "Locked",
	plus: "Renown Plus",
};

/**
 * A cell's word. While the account cannot claim (no Steam), a reached reward
 * says "Reached", never "Claim": the sheet's one ask is the link-Steam panel.
 */
export function stateWord(state: RewardState, claimsOpen: boolean): string {
	return state === "earned" && !claimsOpen ? "Reached" : STATE_WORDS[state];
}

/** "12 Dec" from "2026-12-12"; the text as it came when it is no date. */
export function formatDay(iso: string): string {
	const date = new Date(`${iso}T00:00:00Z`);
	return Number.isNaN(date.getTime())
		? iso
		: date.toLocaleDateString("en-US", {
				day: "numeric",
				month: "short",
				timeZone: "UTC",
			});
}

/** A season item's rule: it turns Vintage when the season ends. */
export function ruleLine(
	reward: BattlePassReward,
	endDate: string,
	seasonOver: boolean
): string {
	if (!reward.season) {
		return "";
	}
	return seasonOver
		? "A season item, Vintage now."
		: `A season item: turns Vintage after ${formatDay(endDate)}.`;
}

/** What a picked cell that cannot be claimed says instead of a button. */
export function detailStateLine(
	state: RewardState,
	level: number,
	authenticated: boolean
): string {
	switch (state) {
		case "claimed":
			return "Claimed. It is in your items.";
		case "plus":
			return PLUS_NOTE;
		default:
			return authenticated
				? `Reach level ${level} to earn it.`
				: "Sign in with Steam to earn it.";
	}
}
