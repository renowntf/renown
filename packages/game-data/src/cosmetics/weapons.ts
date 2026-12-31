// What a merc's weapons wear in the server: killstreak sheens and Australium
// weapons. Both are TF2's own looks, so they are bought with bars or paid by
// play, never sold for money, and neither changes combat.

import { bars, grant, ICONS, kebab } from "./builders";
import type { CosmeticItem } from "./types";

// Killstreak sheens -----------------------------------------------------------

/** The killstreak tier a sheen needs to show: TF2's Specialized Killstreak. */
export const SHEEN_KILLSTREAK_TIER = 2;

/**
 * TF2's seven sheens: name, its number in TF2 (attribute "killstreak
 * idleeffect", items_game.txt), the colour TF2 tints the weapon ("team" is
 * Team Shine, RED or BLU), and the price in bars.
 */
const SHEENS: [string, number, string, number][] = [
	["Team Shine", 1, "team", 36],
	["Deadly Daffodil", 2, "#F2AC0A", 36],
	["Manndarin", 3, "#FF4B05", 36],
	["Mean Green", 4, "#64FF0A", 36],
	["Agonizing Emerald", 5, "#28FF46", 54],
	["Villainous Violet", 6, "#6914FF", 54],
	["Hot Rod", 7, "#FF1EFF", 54],
];

export const sheens: CosmeticItem[] = SHEENS.map(
	([name, sheen, color, price]): CosmeticItem => {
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
			source: bars(price),
		};
	}
);

// Australium weapons ----------------------------------------------------------

/** The weapon mastery rank that pays a weapon's Australium copy: Mastered. */
export const AUSTRALIUM_MASTERY_RANK = 5;
/** What an Australium weapon costs in the catalog, in bars. */
export const AUSTRALIUM_PRICE_BARS = 135;

export interface AustraliumWeapon {
	/** The class that carries it. */
	classId: string;
	/**
	 * Other copies of the weapon TF2 can draw gold, by item definition. Only
	 * the SMG has some: its plain and Festive items carry the gold style too.
	 */
	copies: readonly number[];
	/**
	 * The item definition that has TF2's gold style (items_game.txt, the
	 * style whose picture ends in "_gold"). For a stock weapon that is its
	 * Upgradeable copy; the plain stock item has no gold style.
	 */
	defindex: number;
	name: string;
	/**
	 * The copies that stay as they are, in words for the Store. TF2 gives
	 * them no gold style, or a model without the gold skin (the Festive Black
	 * Box and Eyelander), and the plugin leaves a war paint on (#1005).
	 */
	never: string;
	/** True for a stock weapon: the plain stock item is another definition. */
	stock: boolean;
	/** The weapon's roster id (weapon mastery, tf2-weapons.generated.ts). */
	weapon: string;
}

const australium = (
	name: string,
	classId: string,
	defindex: number,
	never = "",
	stock = false,
	copies: readonly number[] = []
): AustraliumWeapon => ({
	classId,
	copies,
	defindex,
	name,
	never,
	stock,
	weapon: kebab(name),
});

/** A stock weapon's copies without a gold style, the common one first. */
const STOCK_NEVER =
	"the plain stock one, the Festive one, Botkillers and war-painted ones";

/** TF2's nineteen Australium weapons, in class order. */
export const AUSTRALIUM_WEAPONS: readonly AustraliumWeapon[] = [
	australium("Scattergun", "scout", 200, STOCK_NEVER, true),
	australium("Force-a-Nature", "scout", 45, "the Festive one"),
	australium("Rocket Launcher", "soldier", 205, STOCK_NEVER, true),
	australium(
		"Black Box",
		"soldier",
		228,
		"the Festive one and war-painted ones"
	),
	australium("Flame Thrower", "pyro", 208, STOCK_NEVER, true),
	australium("Axtinguisher", "pyro", 38, "the Festive one"),
	australium(
		"Grenade Launcher",
		"demoman",
		206,
		"the plain stock one, the Festive one and war-painted ones",
		true
	),
	australium("Stickybomb Launcher", "demoman", 207, STOCK_NEVER, true),
	australium("Eyelander", "demoman", 132, "the Festive one"),
	australium("Minigun", "heavy", 202, STOCK_NEVER, true),
	australium("Tomislav", "heavy", 424, "war-painted ones"),
	australium("Frontier Justice", "engineer", 141, "the Festive one"),
	australium("Wrench", "engineer", 197, STOCK_NEVER, true),
	australium("Medi Gun", "medic", 211, STOCK_NEVER, true),
	australium("Blutsauger", "medic", 36),
	australium("Sniper Rifle", "sniper", 201, STOCK_NEVER, true),
	australium("SMG", "sniper", 203, "war-painted ones", true, [16, 1149]),
	australium("Knife", "spy", 194, STOCK_NEVER, true),
	australium("Ambassador", "spy", 61, "the Festive one"),
];

/** The catalog id of a weapon's Australium copy. */
export function australiumItemId(weapon: string): string {
	return `australium-${weapon}`;
}

/** Every item definition of the weapon that turns gold. */
export function australiumGoldItems(
	entry: Pick<AustraliumWeapon, "copies" | "defindex">
): number[] {
	return [entry.defindex, ...entry.copies];
}

/** What the weapon's Australium copy does in the server. */
function australiumBlurb(entry: AustraliumWeapon): string {
	return entry.stock && entry.copies.length === 0
		? "Solid gold in the server on TF2's upgradeable copy: a Strange, renamed or killstreak one. Looks only."
		: "Solid gold in the server whenever you carry it. Looks only.";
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
		blurb: australiumBlurb(entry),
		classes: [entry.classId],
		id: australiumItemId(entry.weapon),
		image: `${ICONS}/australium/${entry.weapon}.webp`,
		kind: "australium",
		...(entry.never ? { limit: `Does not turn gold: ${entry.never}.` } : {}),
		name: `Australium ${entry.name}`,
		quality: "strange",
		source: bars(AUSTRALIUM_PRICE_BARS),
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
