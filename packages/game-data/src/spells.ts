// Halloween spells and the Spell Shop's imprints. Spells and imprints are
// bought with Australium bars earned in play, never with money.

export type SpellId =
	| "fireball"
	| "bats"
	| "healing_aura"
	| "meteor_shower"
	| "teleport"
	| "invisibility"
	| "plague"
	| "skeleton_horde";

export interface SpellDefinition {
	effect: string;
	id: SpellId;
	label: string;
	tokenDrop: string;
}

export interface SpellShopItem {
	attributeName: string;
	/** The price in Australium bars, for the spell in !spells and for the
	 *  imprint in !armory alike. */
	costBars: number;
	/** The price a plugin older than Australium bars charges in game. */
	costSpellShards: number;
	description: string;
	id: string;
	label: string;
	spellId: SpellId | null;
	targetSlot: "primary" | "secondary" | "melee" | "any";
}

export const SPELLS: readonly SpellDefinition[] = [
	{
		effect: "Launch a burning projectile",
		id: "fireball",
		label: "Fireball",
		tokenDrop: "fireball",
	},
	{
		effect: "Summon a swarm around the target",
		id: "bats",
		label: "Bats",
		tokenDrop: "bats",
	},
	{
		effect: "Regenerate nearby mercs",
		id: "healing_aura",
		label: "Healing Aura",
		tokenDrop: "healing-aura",
	},
	{
		effect: "Call down an area burst",
		id: "meteor_shower",
		label: "Meteor Shower",
		tokenDrop: "meteor-shower",
	},
	{
		effect: "Blink to a safe route marker",
		id: "teleport",
		label: "Teleport",
		tokenDrop: "teleport",
	},
	{
		effect: "Fade from enemy attention",
		id: "invisibility",
		label: "Invisibility",
		tokenDrop: "invisibility",
	},
	{
		effect: "Spread a damage-over-time curse",
		id: "plague",
		label: "Plague",
		tokenDrop: "plague",
	},
	{
		effect: "Summon temporary skeleton allies",
		id: "skeleton_horde",
		label: "Skeleton Horde",
		tokenDrop: "skeleton-horde",
	},
];

/**
 * Australium bars for each spell and its imprint: a fifth of the old price
 * (SHARDS_PER_BAR in cosmetics/bars.ts), so a spell takes the same play time.
 * The plugin's g_RenownShopCosts (spellshop.inc) holds the same numbers;
 * tests/spell-shop-plugin.test.ts checks them.
 */
const SPELL_COSTS: Readonly<Record<SpellId, number>> = {
	bats: 9,
	fireball: 8,
	healing_aura: 11,
	invisibility: 14,
	meteor_shower: 13,
	plague: 15,
	skeleton_horde: 17,
	teleport: 12,
};

/** What a plugin older than Australium bars charges, until it is replaced. */
const OLD_SPELL_COSTS: Readonly<Record<SpellId, number>> = {
	bats: 45,
	fireball: 40,
	healing_aura: 55,
	invisibility: 70,
	meteor_shower: 65,
	plague: 75,
	skeleton_horde: 85,
	teleport: 60,
};

/** Australium bars for the Golden finish imprint. */
const GOLDEN_FINISH_COST = 24;

/** The imprint that puts a spell's Halloween attribute on one weapon. */
function spellImprint(spell: SpellDefinition): SpellShopItem {
	// "a Healing Aura": the one spell named as a kind of thing.
	const article = spell.id === "healing_aura" ? "a" : "the";
	return {
		attributeName: `spell: ${spell.label.toLowerCase()}`,
		costBars: SPELL_COSTS[spell.id],
		costSpellShards: OLD_SPELL_COSTS[spell.id],
		description: `Apply ${article} ${spell.label} Halloween spell attribute to one weapon lane.`,
		id: `spell-${spell.tokenDrop}`,
		label: `${spell.label} imprint`,
		spellId: spell.id,
		targetSlot: "any",
	};
}

export const SPELL_SHOP_ITEMS: readonly SpellShopItem[] = [
	...SPELLS.map(spellImprint),
	{
		attributeName: "turn to gold on kill",
		costBars: GOLDEN_FINISH_COST,
		costSpellShards: 120,
		description:
			"A cosmetic gold-on-kill finish. It never changes damage or loot.",
		id: "golden-finish",
		label: "Golden finish",
		spellId: null,
		targetSlot: "melee",
	},
];

/**
 * Where a merc buys an imprint while the website does not sell them: the
 * plugin's !renown menu, item "Free armory" (menu.inc). The Store says it in
 * this one line; tests/spell-shop-plugin.test.ts checks it against the menu.
 */
export const SPELL_SHOP_IN_GAME_LINE = "Buy in game: !armory";
