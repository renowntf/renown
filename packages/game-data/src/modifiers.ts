// The modifiers a playlist window can run.

import { botMultiplierModifiers } from "./bot-multiplier";
import { byId } from "./lib/by-id";
import { NO_RESPAWN_MODIFIER } from "./objective-playlists";
import type { ModifierDefinition, ModifierId } from "./playlist-types";

export const MODIFIERS: readonly ModifierDefinition[] = [
	{
		description: "Mercs deal 50% more damage and take 50% more damage.",
		id: "glass_cannon",
		label: "Glass Cannon",
		short: "+50% damage dealt and taken",
	},
	{
		description:
			"Rare robots roll one charge higher: more Megacharged and Chaos robots, with more loot.",
		id: "elite_surge",
		label: "Charge Surge",
		short: "Higher charge classes, more loot",
	},
	{
		description:
			"Gravity drops to 40%. Rocket and sticky jumps go much further.",
		id: "low_gravity",
		label: "Low Gravity",
		short: "40% gravity",
	},
	{
		description:
			"No passive health regeneration. Every robot you destroy heals you for 40 health.",
		id: "bloodlust",
		label: "Bloodlust",
		short: "Kills heal, no regen",
	},
	{
		description:
			"Downed mercs cannot be revived at their grave. They respawn at the next wave.",
		id: "hardcore",
		label: "Hardcore",
		short: "No revives",
	},
	{
		description: "Every credit you pick up is worth twice the Renown XP.",
		id: "double_xp",
		label: "Double XP",
		short: "2x XP from credits",
	},
	{
		description:
			"The x10 servers' rule, MvM style: every credit pays ten times the cash at the Upgrade Station, and every weapon holds ten times the clip and ammo. Max out in two waves. Renown XP stays the same.",
		id: "x10",
		label: "x10",
		short: "10x cash, clips and ammo",
	},
	{
		description:
			"The team holds up to 10 mercs instead of 6, so a party of 7 to 10 can queue together. Without it, every match is a stock team of 6.",
		id: "big_squad",
		label: "Big Squad",
		short: "7 to 10 mercs",
	},
	NO_RESPAWN_MODIFIER,
	...botMultiplierModifiers(),
];

export function isModifierId(value: unknown): value is ModifierId {
	return (
		typeof value === "string" && MODIFIERS.some((entry) => entry.id === value)
	);
}

export function modifierById(id: ModifierId): ModifierDefinition {
	return byId(MODIFIERS, id, "modifier");
}
