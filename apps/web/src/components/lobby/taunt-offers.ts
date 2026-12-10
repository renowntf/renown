// The taunt shop's shelf: every taunt the merc has or the Catalog lists,
// with how the merc stands to it. A taunt the Catalog does not list is not on
// the shelf at all, and while the Catalog lists no taunt the Store's Taunts
// section and the lobby's way to the shop are not shown (R-03, audit of
// 7 Dec 2026): they come back by themselves once the Catalog has taunts.

import { tauntFitsClass } from "./taunt-classes";
import {
	LOBBY_TAUNTS,
	type LobbyTaunt,
	type Owned,
	ownedSet,
	ownsTaunt,
} from "./taunts";

/** How the Catalog says an item is had. */
export type TauntSource =
	| { kind: "bars"; bars: number }
	| { kind: "earned"; how: string }
	| { kind: "free" };

/** A taunt on the shop's shelf, and how the merc stands to it. `playable`
 * is false while the merc's class cannot play it: it is still bought and
 * placed like any other. */
export type TauntOffer = { playable: boolean; taunt: LobbyTaunt } & (
	| { state: "owned" }
	/** For sale: its price in Australium bars. */
	| { bars: number; state: "sale" }
	/** Earned in play, never sold. */
	| { how: string; state: "earned" }
);

/** Whether the Catalog lists any taunt: the rule for showing the shop. */
export function catalogHasTaunts(
	sources: ReadonlyMap<string, unknown>
): boolean {
	return sources.size > 0;
}

/**
 * Every taunt a merc who owns `owned` has or can get, with the Catalog's word
 * on each (`sources`, by item id). Taunts the merc has come first, then
 * those for sale by price, then the earned ones. The merc's class (`classId`) moves nothing
 * on the shelf: it only says which taunts the merc can play now.
 */
export function tauntOffers(
	owned: Owned = [],
	sources: ReadonlyMap<string, TauntSource> = new Map(),
	classId: string | null = null,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): readonly TauntOffer[] {
	const has = ownedSet(owned);
	const offers = taunts.flatMap((taunt): TauntOffer[] => {
		const source = taunt.itemId ? sources.get(taunt.itemId) : undefined;
		const playable = tauntFitsClass(taunt, classId);
		if (ownsTaunt(taunt, has) || source?.kind === "free") {
			return [{ playable, state: "owned", taunt }];
		}
		if (source?.kind === "bars") {
			return [{ bars: source.bars, playable, state: "sale", taunt }];
		}
		if (source?.kind === "earned") {
			return [{ how: source.how, playable, state: "earned", taunt }];
		}
		return [];
	});
	const rank = { earned: 2, owned: 0, sale: 1 } as const;
	return offers
		.map((offer, index) => ({ index, offer }))
		.sort(
			(a, b) =>
				rank[a.offer.state] - rank[b.offer.state] ||
				(a.offer.state === "sale" && b.offer.state === "sale"
					? a.offer.bars - b.offer.bars
					: 0) ||
				a.index - b.index
		)
		.map((entry) => entry.offer);
}
