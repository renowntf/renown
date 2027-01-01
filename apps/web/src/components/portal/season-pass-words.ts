// The season pass sheet's words: dates, a cell's state, and the lines under
// a picked reward.

import type { BattlePassReward } from "@renown/game-data";

import type { RewardState } from "../season-pass-view";
import type { SeasonPassSource } from "../use-season-pass";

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

/** Why nothing can be claimed right now, or null when the pass has answered
 * or nobody is signed in. */
export function claimsClosedLine(source: SeasonPassSource): string | null {
	switch (source) {
		case "loading":
			return "Looking up your rewards.";
		case "down":
			return "Your pass did not load, so rewards cannot be claimed right now.";
		default:
			return null;
	}
}

/** What a merc with rewards to claim is told: the last day for it. Null once
 * the season is over. */
export function claimByLine(
	endDate: string,
	seasonOver: boolean
): string | null {
	return seasonOver
		? null
		: `Claim by ${formatDay(endDate)}. What you leave is lost when the season ends.`;
}

/** The rewards a round left on the track, and why the first one was refused. */
function keptWords(
	asked: number,
	kept: readonly { name: string; reason: string }[]
): string {
	const reason = kept[0]?.reason ?? "";
	return asked === 1
		? reason
		: `Still on the track: ${kept.map(({ name }) => name).join(", ")}. ${reason}`;
}

/**
 * What a round of claims came to: `name` is the first reward asked for, `kept`
 * the ones the pass refused.
 */
export function claimedWords(
	done: number,
	asked: number,
	name: string,
	kept: readonly { name: string; reason: string }[] = []
): string {
	const failed = done + kept.length < asked;
	if (kept.length > 0) {
		const claimed = done > 0 ? `Claimed ${done} of ${asked} rewards. ` : "";
		const rest = failed ? " Try the rest again in a moment." : "";
		return `${claimed}${keptWords(asked, kept)}${rest}`;
	}
	if (done === 0) {
		return "That claim did not go through. Try again in a moment.";
	}
	if (failed) {
		return `Claimed ${done} of ${asked} rewards. Try the rest again in a moment.`;
	}
	return done === 1 ? `Claimed: ${name}` : `Claimed ${done} rewards`;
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
			return "Comes with Renown Plus.";
		default:
			return authenticated
				? `Reach level ${level} to earn it.`
				: "Sign in with Steam to earn it.";
	}
}
