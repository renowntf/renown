// What a Strange item's card says of its counters (tf-strange.ts): what a
// score type counts, the rank a count wears, and the item's type.
//
// The names and ladders come from tf-strange.generated.ts, which
// tools/tf-strange.ts writes from TF2's own files.

import type { TfStrangeCounter } from "./tf-strange";
import {
	TF2_ITEM_TYPES,
	TF2_KILL_EATER_TYPES,
	TF2_STRANGE_LADDERS,
} from "./tf-strange.generated";

/** The ladder a score type's rank climbs unless it names its own. */
const DEFAULT_LADDER = "KillEaterRank";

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
