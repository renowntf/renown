// The taunt shop's shelf: every taunt with how the merc stands to it.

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
	| { kind: "metal"; scrap: number }
	| { kind: "earned"; how: string }
	| { kind: "free" };

/** A taunt on the shop's shelf, and how the merc stands to it. `playable`
 * is false while the merc's class cannot play it: it is still bought and
 * placed like any other. */
export type TauntOffer = { playable: boolean; taunt: LobbyTaunt } & (
	| { state: "owned" }
	/** For sale: its price in Scrap. */
	| { scrap: number; state: "sale" }
	/** Earned in play, never sold. */
	| { how: string; state: "earned" }
	/** Not in the Catalog yet: it can be tried, not had. */
	| { state: "soon" }
);

/**
 * Every taunt for a merc who owns `owned`, with the Catalog's word on each
 * (`sources`, by item id). Taunts the merc has come first, then those for
 * sale by price, then the rest. The merc's class (`classId`) moves nothing
 * on the shelf: it only says which taunts the merc can play now.
 */
export function tauntOffers(
	owned: Owned = [],
	sources: ReadonlyMap<string, TauntSource> = new Map(),
	classId: string | null = null,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): readonly TauntOffer[] {
	const has = ownedSet(owned);
	const offers = taunts.map((taunt): TauntOffer => {
		const source = taunt.itemId ? sources.get(taunt.itemId) : undefined;
		const playable = tauntFitsClass(taunt, classId);
		if (ownsTaunt(taunt, has) || source?.kind === "free") {
			return { playable, state: "owned", taunt };
		}
		if (source?.kind === "metal") {
			return { playable, scrap: source.scrap, state: "sale", taunt };
		}
		if (source?.kind === "earned") {
			return { how: source.how, playable, state: "earned", taunt };
		}
		return { playable, state: "soon", taunt };
	});
	const rank = { earned: 2, owned: 0, sale: 1, soon: 3 } as const;
	return offers
		.map((offer, index) => ({ index, offer }))
		.sort(
			(a, b) =>
				rank[a.offer.state] - rank[b.offer.state] ||
				(a.offer.state === "sale" && b.offer.state === "sale"
					? a.offer.scrap - b.offer.scrap
					: 0) ||
				a.index - b.index
		)
		.map((entry) => entry.offer);
}
