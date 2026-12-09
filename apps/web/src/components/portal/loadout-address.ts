// Which Loadout page an address names. /loadout is the class page,
// /loadout#lobby the lobby backgrounds, /loadout#hat the Hats shelf,
// /loadout#taunts the taunt bar (shelves.ts).
//
// /locker was the old name of the cosmetics shelves. The server sends it on
// to /loadout with its query (next.config.ts redirects): /locker becomes
// /loadout?kind=paint, /locker?kind=hat becomes /loadout?kind=hat, and an
// ?item= rides along. A server redirect cannot set the hash, so the page
// turns ?kind into the shelf here: /loadout?kind=hat becomes /loadout#hat,
// /loadout?kind=paint&item=x becomes /loadout?item=x#paint. A /locker
// address reached inside the portal (an old notification link) is read the
// same way. No markup here (loadout-address.test.ts).

import { isShelfId, type ShelfId } from "./shelves";
import { loadoutHref } from "./store-nav";

/** "class" is the nine mercs and their weapons, "lobby" the lobby
 * background and loading screen; the rest are shelves. */
export type LoadoutPage = "class" | "lobby" | ShelfId;

/** True for a page that is the Loadout's own, not a shelf it shares with
 * the Store. */
function isOwnPage(value: string): value is "lobby" {
	return value === "lobby";
}

/** The shelf an old address opens when its ?kind is missing or unknown. */
export const OLD_LOCKER_SHELF: ShelfId = "paint";

export interface LoadoutAddress {
	page: LoadoutPage;
	/** The address to put in the bar in its place, or null to leave it. */
	rewrite: string | null;
}

const HASH_MARK = /^#/;
const TRAILING_SLASHES = /\/+$/;

/** The page `pathname`, `search` and `hash` name, or null off the Loadout. */
export function loadoutAddress(
	pathname: string,
	search: string,
	hash: string
): LoadoutAddress | null {
	const path = pathname.replace(TRAILING_SLASHES, "");
	if (path !== "/locker" && path !== "/loadout") {
		return null;
	}
	const params = new URLSearchParams(search);
	const kind = params.get("kind");
	if (path === "/locker" || kind !== null) {
		const shelf = isShelfId(kind) ? kind : OLD_LOCKER_SHELF;
		return {
			page: shelf,
			rewrite: loadoutHref(shelf, params.get("item") ?? undefined),
		};
	}
	const value = hash.replace(HASH_MARK, "");
	if (isOwnPage(value)) {
		return { page: value, rewrite: null };
	}
	return { page: isShelfId(value) ? value : "class", rewrite: null };
}
