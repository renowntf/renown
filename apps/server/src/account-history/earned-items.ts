import {
	type CosmeticEarnRule,
	findAchievement,
	masteryStrike,
	SMISSMAS_CONTRACTS,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { recordItemChange } from "./item-changes";

// The history lines of items play pays (cosmetics-earned.ts). Items a reward
// grant or a Smissmas contract gives have a record of their own, which the
// history reads (sources.ts), so they get no second line here.

const SMISSMAS_IDS: ReadonlySet<string> = new Set(
	SMISSMAS_CONTRACTS.map((contract) => contract.id)
);

export interface EarnedItem {
	id: string;
	rule: CosmeticEarnRule;
}

function earnedWords(rule: CosmeticEarnRule): {
	reason: string;
	source: string;
} {
	switch (rule.type) {
		case "achievement":
			return {
				reason: findAchievement(rule.achievementId)?.name ?? "Achievement coin",
				source: "Achievements",
			};
		case "careerLevel":
			return { reason: `Career level ${rule.level}`, source: "Levels" };
		case "classMastery":
			return {
				reason:
					masteryStrike(`${rule.class}:${rule.rank}`)?.name ??
					"Class mastery rank",
				source: "Class mastery",
			};
		case "collectorLevel":
			return { reason: `Collector level ${rule.level}`, source: "Collector" };
		case "contract":
			return { reason: "Contract done", source: "Contracts" };
		case "contributor":
			return {
				reason: "GitHub account with a merged pull request",
				source: "Linked accounts",
			};
		case "discordBooster":
			return {
				reason: "Discord account that boosts the server",
				source: "Linked accounts",
			};
		case "missionClear":
			return { reason: "Mission cleared", source: "Missions" };
		case "playedSeason":
			return {
				reason: `Played in season ${rule.seasonNumber}`,
				source: "Season",
			};
		case "recruitDrive":
			return { reason: "Recruit Drive reward", source: "Recruit Drive" };
		case "seasonLevel":
			return { reason: `Season level ${rule.level}`, source: "Season" };
		case "stat":
			return { reason: "Career stat reached", source: "Career stats" };
		case "weaponMastery":
			return { reason: "Weapon mastery rank", source: "Weapon mastery" };
		default:
			return { reason: "Earned in play", source: "Renown" };
	}
}

/**
 * Writes a line for each earned item about to go in the merc's wallet.
 * `granted` are the items their reward grants give.
 */
export async function recordEarnedItems(
	db: Db,
	steamId: string,
	earned: readonly EarnedItem[],
	granted: ReadonlySet<string>,
	now: Date
): Promise<void> {
	for (const { id, rule } of earned) {
		const recorded =
			granted.has(id) ||
			(rule.type === "contract" && SMISSMAS_IDS.has(rule.contractId));
		if (!recorded) {
			await recordItemChange(db, {
				amount: 1,
				at: now,
				itemId: id,
				steamId,
				...earnedWords(rule),
			});
		}
	}
}
