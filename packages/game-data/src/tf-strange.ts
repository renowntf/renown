// A Strange item's counters, as TF2 keeps them and its item card shows them.
//
// TF2 counts with "kill eater" attributes, each a pair: a count (stored as a
// whole number) and its score type (stored as a float), the id of what it
// counts in items_game.txt's kill_eater_score_types ("Kills", "Robots
// Destroyed"). The first pair is the item's own Strange counter; its count
// sets the rank ("Hale's Own"). The "user" pairs hold Strange parts. Steam's
// backpack (tf-loadout.ts) and the game server's report both carry them as
// `strange`: [{ count, type }], the item's own counter first.
//
// The names and ladders come from tf-strange.generated.ts, which
// tools/tf-strange.ts writes from TF2's own files.

import type { SteamBackpackItem } from "./tf-loadout";
import {
	TF2_ITEM_TYPES,
	TF2_KILL_EATER_TYPES,
	TF2_STRANGE_LADDERS,
} from "./tf-strange.generated";

/** One Strange counter: how many, and TF2's score type id for what. */
export interface TfStrangeCounter {
	count: number;
	type: number;
}

/**
 * TF2's kill eater attributes (definition indexes), count and score type,
 * in the order its card lists them: "kill eater" (214, 292), "kill eater 2"
 * (294, 293), "kill eater 3" (494, 495), then the three Strange part slots
 * "kill eater user 1" to "3" (379 to 384).
 */
export const TF_KILL_EATER_ATTRIBUTES: readonly {
	count: number;
	type: number;
}[] = [
	{ count: 214, type: 292 },
	{ count: 294, type: 293 },
	{ count: 494, type: 495 },
	{ count: 379, type: 380 },
	{ count: 381, type: 382 },
	{ count: 383, type: 384 },
];

/** The most counters an item holds, one per kill eater pair. */
export const TF_STRANGE_COUNTERS = TF_KILL_EATER_ATTRIBUTES.length;

/** A count is TF2's unsigned 32-bit number. */
export const TF_STRANGE_COUNT_LIMIT = 0xff_ff_ff_ff;

/** Score type ids run 0 to a little over 100; this is far past the last. */
export const TF_STRANGE_TYPE_LIMIT = 1000;

/** The ladder a score type's rank climbs unless it names its own. */
const DEFAULT_LADDER = "KillEaterRank";

/** A whole number's bits read as a float, as Steam pairs the two. */
export function bitsAsFloat(bits: number): number {
	return new Float32Array(new Uint32Array([bits]).buffer)[0] ?? Number.NaN;
}

/** A float's bits read as a whole number. */
export function floatAsBits(float: number): number {
	return new Uint32Array(new Float32Array([float]).buffer)[0] ?? Number.NaN;
}

function isCount(value: number): boolean {
	return (
		Number.isInteger(value) && value >= 0 && value <= TF_STRANGE_COUNT_LIMIT
	);
}

function isType(value: number): boolean {
	return (
		Number.isInteger(value) && value >= 0 && value <= TF_STRANGE_TYPE_LIMIT
	);
}

type SteamAttribute = NonNullable<SteamBackpackItem["attributes"]>[number];

function plainValue(found: SteamAttribute): number {
	return found.value === undefined || found.value === ""
		? Number.NaN
		: Number(found.value);
}

/** A count: Steam's `value` is the number, `float_value` its bits as a float. */
function countOf(found: SteamAttribute): number | undefined {
	const value = plainValue(found);
	if (isCount(value)) {
		return value;
	}
	const bits =
		typeof found.float_value === "number"
			? floatAsBits(found.float_value)
			: Number.NaN;
	return isCount(bits) ? bits : undefined;
}

/** A score type: Steam's `float_value` is the number, `value` its bits. */
function typeOf(found: SteamAttribute): number | undefined {
	const value = plainValue(found);
	const candidates = [
		typeof found.float_value === "number" ? found.float_value : Number.NaN,
		isCount(value) ? bitsAsFloat(value) : Number.NaN,
		value,
	];
	return candidates.find(isType);
}

/**
 * The Strange counters on a backpack item, the item's own first; undefined
 * for an item with no Strange counter. The item's own counter counts Kills
 * when it names no score type, as in TF2; a part with no score type is left
 * out.
 */
export function strangeFromBackpack(
	item: SteamBackpackItem
): TfStrangeCounter[] | undefined {
	const find = (id: number) =>
		item.attributes?.find((entry) => entry.defindex === id);
	const counters: TfStrangeCounter[] = [];
	for (const [index, pair] of TF_KILL_EATER_ATTRIBUTES.entries()) {
		const countAttribute = find(pair.count);
		const count = countAttribute ? countOf(countAttribute) : undefined;
		if (count === undefined) {
			if (index === 0) {
				return;
			}
			continue;
		}
		const typeAttribute = find(pair.type);
		let type: number | undefined;
		if (typeAttribute) {
			type = typeOf(typeAttribute);
		} else if (index === 0) {
			type = 0;
		}
		if (type !== undefined) {
			counters.push({ count, type });
		}
	}
	return counters.length > 0 ? counters : undefined;
}

/**
 * Counters from the API or a stored loadout, checked: whole numbers in
 * range, at most one per kill eater pair. Undefined when none are left.
 */
export function cleanStrangeCounters(
	value: unknown
): TfStrangeCounter[] | undefined {
	if (!Array.isArray(value)) {
		return;
	}
	const counters: TfStrangeCounter[] = [];
	for (const entry of value.slice(0, TF_STRANGE_COUNTERS)) {
		const { count, type } = (entry ?? {}) as Record<string, unknown>;
		if (
			typeof count === "number" &&
			typeof type === "number" &&
			isCount(count) &&
			isType(type)
		) {
			counters.push({ count, type });
		}
	}
	return counters.length > 0 ? counters : undefined;
}

/** What a score type counts, in English: "Robots Destroyed". */
export function tfStrangeTypeName(type: number): string | undefined {
	return TF2_KILL_EATER_TYPES[type]?.name;
}

/** The rank a counter's count wears on its score type's ladder. */
export function tfStrangeRank(counter: TfStrangeCounter): string | undefined {
	const ladder =
		TF2_STRANGE_LADDERS[TF2_KILL_EATER_TYPES[counter.type]?.ladder ?? ""] ??
		TF2_STRANGE_LADDERS[DEFAULT_LADDER] ??
		[];
	return ladder.findLast((rank) => counter.count >= rank.from)?.name;
}

let itemTypes: Map<number, string> | undefined;

/** The item type TF2's card names for an item: "Rocket Launcher" for the
 * Direct Hit. Undefined for an item TF2's schema gives none. */
export function tfItemTypeName(defindex: number): string | undefined {
	if (!itemTypes) {
		itemTypes = new Map();
		for (const [type, ids] of Object.entries(TF2_ITEM_TYPES)) {
			for (const id of ids) {
				const [first, last] = typeof id === "number" ? [id, id] : id;
				for (let at = first; at <= last; at += 1) {
					itemTypes.set(at, type);
				}
			}
		}
	}
	return itemTypes.get(defindex);
}

/** A count as the site writes one, with thousands commas: "1,234". */
export function tfStrangeCount(count: number): string {
	return count.toLocaleString("en-US");
}
