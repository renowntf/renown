// What trades: token item ids and stacks of them, merged and in order.

import { oneOf } from "../lib/parse";
import { TF_CLASS_IDS } from "../live-match";

const TOKEN_KINDS = ["class", "weapon"] as const;
const TOKEN_TIER_IDS = ["freelance", "mercenary", "commando", "elite"] as const;
const WEAPON_SLOTS = ["primary", "secondary", "melee"] as const;

export type TradeTokenKind = (typeof TOKEN_KINDS)[number];
export type TradeTokenTier = (typeof TOKEN_TIER_IDS)[number];

/** Some number of one item. Tokens stack, so a side lists stacks. */
export interface TradeStack {
	count: number;
	/** `token:<kind>:<tier>:<class or slot>`, e.g. `token:class:elite:medic`. */
	itemId: string;
}

/** A token inventory as the profile holds it: `class:freelance:soldier`. */
export type TradeTokens = Readonly<Record<string, number>>;

export interface TradeTokenItem {
	/** The class or the weapon slot. */
	identity: string;
	kind: TradeTokenKind;
	tier: TradeTokenTier;
	/** The key in the profile's token inventory. */
	tokenKey: string;
}

/** Reads a trade item id. Null for anything that is not a tradable item. */
export function parseTradeItemId(itemId: string): TradeTokenItem | null {
	const [prefix, kind = "", tier = "", identity = "", extra] =
		itemId.split(":");
	if (
		prefix !== "token" ||
		extra !== undefined ||
		!oneOf(TOKEN_KINDS, kind) ||
		!oneOf(TOKEN_TIER_IDS, tier)
	) {
		return null;
	}
	const known =
		kind === "class"
			? oneOf(TF_CLASS_IDS, identity)
			: oneOf(WEAPON_SLOTS, identity);
	return known
		? { identity, kind, tier, tokenKey: `${kind}:${tier}:${identity}` }
		: null;
}

/**
 * Tokens are the only items that trade today. Medals, grades, badges, titles,
 * spell tokens and weapon imprints are earned by one merc and stay with them.
 */
export function isTradableItem(itemId: string): boolean {
	return parseTradeItemId(itemId) !== null;
}

function stackOrder(itemId: string): number {
	const item = parseTradeItemId(itemId);
	if (!item) {
		return 0;
	}
	const identities: readonly string[] =
		item.kind === "class" ? TF_CLASS_IDS : WEAPON_SLOTS;
	// Best tier first, then classes before weapons, in TF2's class order.
	return (
		TOKEN_TIER_IDS.indexOf(item.tier) * -1000 +
		TOKEN_KINDS.indexOf(item.kind) * 100 +
		identities.indexOf(item.identity)
	);
}

/** Merges repeats, drops empty and unknown stacks, and puts them in order. */
export function normalizeStacks(
	stacks: readonly TradeStack[]
): readonly TradeStack[] {
	const totals = new Map<string, number>();
	for (const stack of stacks) {
		const count = Math.trunc(stack.count);
		if (count > 0 && isTradableItem(stack.itemId)) {
			totals.set(stack.itemId, (totals.get(stack.itemId) ?? 0) + count);
		}
	}
	return [...totals]
		.map(([itemId, count]) => ({ count, itemId }))
		.sort((a, b) => stackOrder(a.itemId) - stackOrder(b.itemId));
}

/** Everything in a token inventory that can be traded. */
export function tradableStacks(tokens: TradeTokens): readonly TradeStack[] {
	return normalizeStacks(
		Object.entries(tokens).map(([key, count]) => ({
			count,
			itemId: `token:${key}`,
		}))
	);
}

export function stackTotal(stacks: readonly TradeStack[]): number {
	return stacks.reduce((total, stack) => total + stack.count, 0);
}

export function sameStacks(
	a: readonly TradeStack[],
	b: readonly TradeStack[]
): boolean {
	const left = normalizeStacks(a);
	const right = normalizeStacks(b);
	return (
		left.length === right.length &&
		left.every(
			(stack, index) =>
				stack.itemId === right[index]?.itemId &&
				stack.count === right[index]?.count
		)
	);
}
