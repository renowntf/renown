"use client";

// The Mann Co. Store's place (store-place.ts) as the page holds it: read from
// the address's hash, kept in step as the portal moves the address, and
// written back when a tab or an item type is picked.

import { useEffect, useState } from "react";

import { firstPageSearch } from "./store-filters";
import { PORTAL_GO_EVENT } from "./store-nav";
import { type StorePlace, storeHashOf, storePlaceOfHash } from "./store-place";
import { tellShelf } from "./use-shelf-filters";

const HOME: StorePlace = { tab: "home", type: null };

export function useStorePlace(): [StorePlace, (place: StorePlace) => void] {
	const [place, setPlace] = useState<StorePlace>(HOME);
	useEffect(() => {
		function read() {
			setPlace(storePlaceOfHash(window.location.hash));
		}
		read();
		// The portal moves the address first; read it once it has.
		function soon() {
			window.setTimeout(read, 0);
		}
		window.addEventListener("popstate", read);
		window.addEventListener(PORTAL_GO_EVENT, soon);
		return () => {
			window.removeEventListener("popstate", read);
			window.removeEventListener(PORTAL_GO_EVENT, soon);
		};
	}, []);
	function go(next: StorePlace) {
		setPlace(next);
		const { pathname, search } = window.location;
		window.history.replaceState(
			window.history.state,
			"",
			`${pathname}${firstPageSearch(search)}${storeHashOf(next)}`
		);
		tellShelf();
	}
	return [place, go];
}
