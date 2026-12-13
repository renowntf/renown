// The robot tiers: how big, tough and rewarding a robot of each tier is.

import { byId } from "./lib/by-id";
import { TF2_GRADE_COLOURS } from "./tf2-colours";

export type BotTier =
	| "civilian"
	| "freelance"
	| "mercenary"
	| "commando"
	| "assassin"
	| "elite";

export interface BotTierDefinition {
	color: string;
	colorName: string;
	healthMultiplier: number;
	id: BotTier;
	label: string;
	lootMultiplier: number;
	scale: number;
	tokenChance: number;
}

export const BOT_TIERS = [
	{
		color: TF2_GRADE_COLOURS.civilian,
		colorName: "pale steel",
		healthMultiplier: 0.75,
		id: "civilian",
		label: "Civilian",
		lootMultiplier: 0.75,
		scale: 0.9,
		tokenChance: 1,
	},
	{
		color: TF2_GRADE_COLOURS.freelance,
		colorName: "steel blue",
		healthMultiplier: 1,
		id: "freelance",
		label: "Freelance",
		lootMultiplier: 1,
		scale: 1,
		tokenChance: 4,
	},
	{
		color: TF2_GRADE_COLOURS.mercenary,
		colorName: "signal blue",
		healthMultiplier: 1.5,
		id: "mercenary",
		label: "Mercenary",
		lootMultiplier: 1.75,
		scale: 1.15,
		tokenChance: 9,
	},
	{
		color: TF2_GRADE_COLOURS.commando,
		colorName: "violet",
		healthMultiplier: 2.25,
		id: "commando",
		label: "Commando",
		lootMultiplier: 3,
		scale: 1.32,
		tokenChance: 17,
	},
	{
		color: TF2_GRADE_COLOURS.assassin,
		colorName: "magenta",
		healthMultiplier: 3.5,
		id: "assassin",
		label: "Assassin",
		lootMultiplier: 5,
		scale: 1.58,
		tokenChance: 32,
	},
	{
		color: TF2_GRADE_COLOURS.elite,
		colorName: "signal red",
		healthMultiplier: 5.5,
		id: "elite",
		label: "Elite",
		lootMultiplier: 9,
		scale: 2,
		tokenChance: 60,
	},
] as const satisfies readonly BotTierDefinition[];

export function botTierById(tier: BotTier): BotTierDefinition {
	return byId(BOT_TIERS, tier, "bot tier");
}
