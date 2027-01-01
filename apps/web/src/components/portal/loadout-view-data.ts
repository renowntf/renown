// The Loadout's pure data: the nine class tiles, the tokens held for a slot,
// the quality ink a slot wears, the TF2 cosmetics panel's words for each state
// of the Steam backpack read, and where a class's gear was read.

import type {
	TfClassId,
	TfClassLoadout,
	TokenKind,
	TokenTier,
} from "@renown/game-data";
import { TOKEN_TIERS } from "@renown/game-data";
import type { CSSProperties } from "react";

import type { TokenInventory } from "./items-view";
import type { TfCosmeticsNote } from "./loadout-parts";
import type { TfLoadoutState } from "./use-tf-loadout";

export type LoadoutClass =
	| "demoman"
	| "engineer"
	| "heavy"
	| "medic"
	| "pyro"
	| "scout"
	| "sniper"
	| "soldier"
	| "spy";

/** One class tile across the top of the Loadout. */
export interface LoadoutClassEntry {
	id: LoadoutClass;
	label: string;
	role: string;
}

export const LOADOUT_CLASSES: readonly LoadoutClassEntry[] = [
	{ id: "scout", label: "Scout", role: "Offense" },
	{ id: "soldier", label: "Soldier", role: "Offense" },
	{ id: "pyro", label: "Pyro", role: "Offense" },
	{ id: "demoman", label: "Demoman", role: "Defense" },
	{ id: "heavy", label: "Heavy", role: "Defense" },
	{ id: "engineer", label: "Engineer", role: "Defense" },
	{ id: "medic", label: "Medic", role: "Support" },
	{ id: "sniper", label: "Sniper", role: "Support" },
	{ id: "spy", label: "Spy", role: "Support" },
];

/** A class's standing portrait from TF2's own class picker (the game's
 * class_sel_sm art), for the row of nine across the top. */
export function classPortrait(id: string): string {
	return `/assets/tf2/loadout/class-${id}.webp`;
}

/** No TF2 loadout to show (signed out, private backpack): the merc wears
 * stock, holding the stock primary in TF2's stand pose. */
export const STOCK_LOADOUT: TfClassLoadout = [];

/** How many tokens of one tier are held for a class or weapon slot. */
export interface TierCount {
	color: string;
	count: number;
	label: string;
	tier: TokenTier;
}

/** The tokens held for one class or weapon slot, best tier first. */
export function tokenCounts(
	inventory: TokenInventory,
	kind: TokenKind,
	identity: string
): TierCount[] {
	return TOKEN_TIERS.map((tier) => ({
		color: tier.color,
		count: inventory[`${kind}:${tier.id}:${identity}`] ?? 0,
		label: tier.label,
		tier: tier.id,
	}));
}

/** The highest tier held, which names the slot's quality like TF2 does. */
export function bestTier(counts: readonly TierCount[]): TierCount | null {
	return counts.findLast((entry) => entry.count > 0) ?? null;
}

export function quality(color: string | undefined): CSSProperties {
	return { "--quality": color ?? "var(--q-normal)" } as CSSProperties;
}

/** The TF2 cosmetics panel's words for each loadout state. */
export function cosmeticsNote(state: TfLoadoutState): TfCosmeticsNote {
	switch (state.kind) {
		case "ready":
			return { kind: "items" };
		case "loading":
			return { kind: "message", text: "Reading your TF2 backpack..." };
		case "signed-out":
			return {
				kind: "message",
				text: "Sign in with Steam to show the hats and miscs you wear in TF2.",
			};
		case "steam":
			return { feature: state.feature, kind: "steam" };
		case "private":
			return {
				kind: "message",
				text: "Your TF2 backpack is private. Make your inventory public on Steam to show your hats here.",
				tone: "warn",
			};
		default:
			return {
				kind: "message",
				text: "Your TF2 cosmetics can't be read right now.",
			};
	}
}

/** Where the gear shown for a class was read, and when. */
export function tfReadOf(
	state: Extract<TfLoadoutState, { kind: "ready" }>,
	classId: TfClassId
): { at: string; from: string } {
	const seen = state.seenInGame?.[classId];
	return {
		at: seen ?? state.loadout.fetchedAt,
		from: seen || state.source === "game" ? "Seen in game" : "From Steam",
	};
}
