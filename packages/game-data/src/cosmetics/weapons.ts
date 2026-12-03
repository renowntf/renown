// What a merc's weapons wear in the server: killstreak sheens and Australium
// weapons. Both are TF2's own looks, so they are bought with metal or paid by
// play, never sold for money, and neither changes combat.

import { grant, ICONS, kebab, metal, REFINED } from "./builders";
import type { CosmeticItem } from "./types";

// Killstreak sheens -----------------------------------------------------------

/** The killstreak tier a sheen needs to show: TF2's Specialized Killstreak. */
export const SHEEN_KILLSTREAK_TIER = 2;

/**
 * TF2's seven sheens: name, its number in TF2 (attribute "killstreak
 * idleeffect", items_game.txt), the colour TF2 tints the weapon ("team" is
 * Team Shine, RED or BLU), and the price in Scrap.
 */
const SHEENS: [string, number, string, number][] = [
	["Team Shine", 1, "team", 4 * REFINED],
	["Deadly Daffodil", 2, "#F2AC0A", 4 * REFINED],
	["Manndarin", 3, "#FF4B05", 4 * REFINED],
	["Mean Green", 4, "#64FF0A", 4 * REFINED],
	["Agonizing Emerald", 5, "#28FF46", 6 * REFINED],
	["Villainous Violet", 6, "#6914FF", 6 * REFINED],
	["Hot Rod", 7, "#FF1EFF", 6 * REFINED],
];

export const sheens: CosmeticItem[] = SHEENS.map(
	([name, sheen, color, scrap]): CosmeticItem => {
		const id = `sheen-${kebab(name)}`;
		return {
			alsoEarned: { how: "A season pass reward", rule: grant(id) },
			blurb:
				color === "team"
					? "Your weapons count killstreaks and glint RED or BLU, after your team."
					: "Your weapons count killstreaks and glint this colour as the streak grows.",
			color,
			id,
			kind: "sheen",
			name: `Killstreak Sheen: ${name}`,
			quality: "unique",
			sheen,
			source: metal(scrap),
		};
	}
);

// Australium weapons ----------------------------------------------------------

/** The weapon mastery rank that pays a weapon's Australium copy: Mastered. */
export const AUSTRALIUM_MASTERY_RANK = 5;
/** What an Australium weapon costs in the catalog, in Scrap. */
export const AUSTRALIUM_PRICE_SCRAP = 15 * REFINED;

export interface AustraliumWeapon {
	/** The class that carries it. */
	classId: string;
	/**
	 * The item definition that has TF2's gold style (items_game.txt, the
	 * style whose picture ends in "_gold"). For a stock weapon that is its
	 * Upgradeable copy; the plain stock item has no gold style.
	 */
	defindex: number;
	name: string;
	/** True for a stock weapon: the plain stock item is another definition. */
	stock: boolean;
	/** The weapon's roster id (weapon mastery, tf2-weapons.generated.ts). */
	weapon: string;
}

const australium = (
	name: string,
	classId: string,
	defindex: number,
	stock = false
): AustraliumWeapon => ({
	classId,
	defindex,
	name,
	stock,
	weapon: kebab(name),
});

/** TF2's nineteen Australium weapons, in class order. */
export const AUSTRALIUM_WEAPONS: readonly AustraliumWeapon[] = [
	australium("Scattergun", "scout", 200, true),
	australium("Force-a-Nature", "scout", 45),
	australium("Rocket Launcher", "soldier", 205, true),
	australium("Black Box", "soldier", 228),
	australium("Flame Thrower", "pyro", 208, true),
	australium("Axtinguisher", "pyro", 38),
	australium("Grenade Launcher", "demoman", 206, true),
	australium("Stickybomb Launcher", "demoman", 207, true),
	australium("Eyelander", "demoman", 132),
	australium("Minigun", "heavy", 202, true),
	australium("Tomislav", "heavy", 424),
	australium("Frontier Justice", "engineer", 141),
	australium("Wrench", "engineer", 197, true),
	australium("Medi Gun", "medic", 211, true),
	australium("Blutsauger", "medic", 36),
	australium("Sniper Rifle", "sniper", 201, true),
	australium("SMG", "sniper", 203, true),
	australium("Knife", "spy", 194, true),
	australium("Ambassador", "spy", 61),
];

/** The catalog id of a weapon's Australium copy. */
export function australiumItemId(weapon: string): string {
	return `australium-${weapon}`;
}

export const australiums: CosmeticItem[] = AUSTRALIUM_WEAPONS.map(
	(entry): CosmeticItem => ({
		alsoEarned: {
			how: `Master the ${entry.name} (weapon mastery Rank V)`,
			rule: {
				rank: AUSTRALIUM_MASTERY_RANK,
				type: "weaponMastery",
				weapon: entry.weapon,
			},
		},
		blurb: entry.stock
			? "Solid gold in the server when you carry TF2's upgradeable copy (a Strange, renamed or killstreak one). The plain stock one stays as it is."
			: "Solid gold in the server whenever you carry it. Looks only.",
		classes: [entry.classId],
		id: australiumItemId(entry.weapon),
		image: `${ICONS}/australium/${entry.weapon}.webp`,
		kind: "australium",
		name: `Australium ${entry.name}`,
		quality: "strange",
		source: metal(AUSTRALIUM_PRICE_SCRAP),
		weapon: entry.weapon,
	})
);

const AUSTRALIUM_BY_ITEM: ReadonlyMap<string, AustraliumWeapon> = new Map(
	AUSTRALIUM_WEAPONS.map((entry) => [australiumItemId(entry.weapon), entry])
);

/** The weapon an Australium catalog item turns gold. */
export function australiumWeapon(
	itemId: unknown
): AustraliumWeapon | undefined {
	return typeof itemId === "string"
		? AUSTRALIUM_BY_ITEM.get(itemId)
		: undefined;
}
