// Upgrade tokens: the tiers, the class token catalog and the weapon recipes.

import { byId } from "./lib/by-id";
import { TF2_GRADE_COLOURS } from "./tf2-colours";

export type WeaponSlot = "primary" | "secondary" | "melee";
export type TokenTier = "freelance" | "mercenary" | "commando" | "elite";
export type TokenKind = "class" | "weapon";

export interface TokenTierDefinition {
	color: string;
	id: TokenTier;
	inputCount: number;
	inputTier: TokenTier | null;
	label: string;
	scale: number;
}

export interface TokenDefinition {
	className: string;
	effect: string;
	id: string;
	kind: TokenKind;
	label: string;
	size: number;
	slot: WeaponSlot | null;
	tier: TokenTier;
	weaponName: string;
}

export interface TokenRecipe {
	className: string;
	effect: string;
	id: string;
	inputCount: number;
	kind: TokenKind;
	label: string;
	slot: WeaponSlot | null;
	sourceTier: TokenTier;
	targetTier: TokenTier;
	weaponName: string;
}

export const TOKEN_TIERS = [
	{
		color: TF2_GRADE_COLOURS.freelance,
		id: "freelance",
		inputCount: 0,
		inputTier: null,
		label: "Freelance",
		scale: 1,
	},
	{
		color: TF2_GRADE_COLOURS.mercenary,
		id: "mercenary",
		inputCount: 20,
		inputTier: "freelance",
		label: "Mercenary",
		scale: 1.15,
	},
	{
		color: TF2_GRADE_COLOURS.commando,
		id: "commando",
		inputCount: 10,
		inputTier: "mercenary",
		label: "Commando",
		scale: 1.32,
	},
	{
		color: TF2_GRADE_COLOURS.elite,
		id: "elite",
		inputCount: 5,
		inputTier: "commando",
		label: "Elite",
		scale: 1.58,
	},
] as const satisfies readonly TokenTierDefinition[];

const TOKEN_CLASSES = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demoman",
	"Heavy",
	"Engineer",
	"Medic",
	"Sniper",
	"Spy",
] as const;

const TOKEN_SLOTS: readonly WeaponSlot[] = ["primary", "secondary", "melee"];

/**
 * The Freelance token of each class and weapon slot, by its inventory key:
 * `class:freelance:scout`, `weapon:freelance:melee`.
 */
export const FREELANCE_TOKEN_KEYS: readonly string[] = [
	...TOKEN_CLASSES.map(
		(className) => `class:freelance:${className.toLowerCase()}`
	),
	...TOKEN_SLOTS.map((slot) => `weapon:freelance:${slot}`),
];

/** True for the inventory key of a Freelance token, and nothing else. */
export function isFreelanceToken(key: unknown): key is string {
	return typeof key === "string" && FREELANCE_TOKEN_KEYS.includes(key);
}

export const TOKEN_CATALOG: readonly TokenDefinition[] = TOKEN_CLASSES.flatMap(
	(className) =>
		TOKEN_TIERS.map((tier) => ({
			className,
			effect: `${tier.label} class upgrade tier for ${className}`,
			id: `class-${className.toLowerCase()}-${tier.id}`,
			kind: "class" as const,
			label: `${className} ${tier.label} token`,
			size: tier.scale,
			slot: null,
			tier: tier.id,
			weaponName: `${className} class upgrade`,
		}))
);

export const TOKEN_RECIPES: readonly TokenRecipe[] = [
	{
		className: "Scout",
		effect: "Extend Scattergun MvM upgrades",
		id: "scout-primary-token",
		inputCount: 20,
		kind: "weapon",
		label: "Scattergun token",
		slot: "primary",
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: "Scattergun",
	},
	{
		className: "Soldier",
		effect: "Extend Buff Banner MvM upgrades",
		id: "soldier-secondary-token",
		inputCount: 10,
		kind: "weapon",
		label: "Banner token",
		slot: "secondary",
		sourceTier: "mercenary",
		targetTier: "commando",
		weaponName: "Buff Banner",
	},
	{
		className: "Pyro",
		effect: "Extend Powerjack MvM upgrades",
		id: "pyro-melee-token",
		inputCount: 5,
		kind: "weapon",
		label: "Powerjack token",
		slot: "melee",
		sourceTier: "commando",
		targetTier: "elite",
		weaponName: "Powerjack",
	},
	{
		className: "Medic",
		effect: "Extend Medi Gun MvM upgrades",
		id: "medic-secondary-token",
		inputCount: 20,
		kind: "weapon",
		label: "Medi Gun token",
		slot: "secondary",
		sourceTier: "freelance",
		targetTier: "mercenary",
		weaponName: "Medi Gun",
	},
];

export function tokenTierById(tier: TokenTier): TokenTierDefinition {
	return byId(TOKEN_TIERS, tier, "token tier");
}

export function tokenCraftInputCount(sourceTier: TokenTier): number {
	return tokenTierById(
		sourceTier === "freelance"
			? "mercenary"
			: sourceTier === "mercenary"
				? "commando"
				: "elite"
	).inputCount;
}
