// The charged robots on the season update page, read from the game's own
// table (robot-charge.ts, the same numbers the plugin rolls), so the page
// can't drift from what a server does.

import {
	ROBOT_CHAOS_TRAITS,
	ROBOT_CHARGE_CLASSES,
	type RobotChargeClass,
} from "@renown/game-data";

export type ChargedTierId = Exclude<RobotChargeClass, "stock">;

export interface ChargedTier {
	color: string;
	id: ChargedTierId;
	name: string;
	/** What the merc who destroys it gets. */
	reward: string;
	/** How much bigger than stock the game draws it. */
	scale: number;
	/** Its share of the charged robots. */
	share: string;
	stats: string[];
}

/** "1.3x size", or nothing when the stat is stock. */
function times(value: number, what: string): string | null {
	return value === 1 ? null : `${value}x ${what}`;
}

/** "Fires 30% faster", or nothing when the stat is stock. */
function faster(value: number, verb: string): string | null {
	return value === 1
		? null
		: `${verb} ${Math.round((value - 1) * 100)}% faster`;
}

const TOKEN_TIER_NAMES: Record<string, string> = {
	commando: "Commando",
	elite: "Elite",
	freelance: "Freelance",
	mercenary: "Mercenary",
};

/** What a charged robot pays its killer, in the order the game pays it. */
function rewardOf(entry: (typeof ROBOT_CHARGE_CLASSES)[number]): string {
	const parts = [`${entry.xp} XP`];
	const tier = TOKEN_TIER_NAMES[entry.tokenTier] ?? entry.tokenTier;
	// A Cursed robot drops a second Elite token beside the first (drops.inc).
	if (entry.tokenTier === "elite") {
		parts.push(`two ${tier} tokens`);
	} else {
		parts.push(
			entry.tokenChance >= 100
				? `a ${tier} token every time`
				: `a ${tier} token ${entry.tokenChance}% of the time`
		);
	}
	if (entry.bars > 0) {
		parts.push(`a crystal of ${entry.bars} Australium bars`);
	}
	return parts.length > 2
		? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
		: parts.join(" and ");
}

/** Overcharged, Australium and Cursed, as the game rolls them. */
export const CHARGED_TIERS: ChargedTier[] = ROBOT_CHARGE_CLASSES.filter(
	(entry) => entry.id !== "stock"
).map((entry) => ({
	color: entry.color,
	id: entry.id as ChargedTierId,
	name: entry.label,
	reward: rewardOf(entry),
	scale: entry.scale,
	share: `${entry.share}% of charged robots`,
	stats: [
		times(entry.scale, "size"),
		times(entry.healthMultiplier, "health"),
		times(entry.damageMultiplier, "damage"),
		faster(entry.fireRateMultiplier, "Fires"),
		faster(entry.moveMultiplier, "Moves"),
	].filter((stat): stat is string => stat !== null),
}));

/** The Curses: a Cursed robot rolls two different ones. */
export const CHAOS_TRAITS: { name: string; text: string }[] =
	ROBOT_CHAOS_TRAITS.map((trait) => ({ name: trait.label, text: trait.text }));
