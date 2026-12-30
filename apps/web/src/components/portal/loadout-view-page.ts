"use client";

// Which shelf of the Loadout is open, read from the address
// (loadout-address.ts, which also turns an old /locker address into the
// Loadout's). The browser's back button moves between them.

import { useEffect, useState } from "react";
import { useHydrated } from "../playlist-data";
import { type LoadoutPage, loadoutAddress } from "./loadout-address";
import { windowTitle } from "./portal-routes";
import { PORTAL_GO_EVENT } from "./store-nav";

export type { LoadoutPage } from "./loadout-address";

/** The page the address names, putting the Loadout's own address in the bar
 * in place of an old one. */
function pageOfLocation(): LoadoutPage {
	if (typeof window === "undefined") {
		return "class";
	}
	const { hash, pathname, search } = window.location;
	const address = loadoutAddress(pathname, search, hash);
	if (!address) {
		return "class";
	}
	if (address.rewrite) {
		window.history.replaceState(window.history.state, "", address.rewrite);
	}
	return address.page;
}

/** Opens a Loadout page. */
export type OpenLoadoutPage = (next: LoadoutPage) => void;

/** The open Loadout page, and how to switch. */
export function useLoadoutPage(): {
	openPage: OpenLoadoutPage;
	page: LoadoutPage;
} {
	// The server never sees the part after #, so its first drawing is always the
	// class shelf. The browser starts from the same one, then opens the shelf the
	// address names.
	const hydrated = useHydrated();
	const [page, setPage] = useState<LoadoutPage>(() =>
		hydrated ? pageOfLocation() : "class"
	);
	useEffect(() => {
		const sync = () => {
			const { hash, pathname, search } = window.location;
			if (loadoutAddress(pathname, search, hash)) {
				setPage(pageOfLocation());
			}
		};
		sync();
		// A link from another screen moves the address first; read it once it has.
		const soon = () => window.setTimeout(sync, 0);
		window.addEventListener("popstate", sync);
		window.addEventListener("hashchange", sync);
		window.addEventListener(PORTAL_GO_EVENT, soon);
		return () => {
			window.removeEventListener("popstate", sync);
			window.removeEventListener("hashchange", sync);
			window.removeEventListener(PORTAL_GO_EVENT, soon);
		};
	}, []);
	function openPage(next: LoadoutPage) {
		setPage(next);
		const url = next === "class" ? "/loadout" : `/loadout#${next}`;
		const { hash, pathname } = window.location;
		if (`${pathname}${hash}` !== url) {
			window.history.pushState(null, "", url);
		}
		document.title = windowTitle("/loadout");
	}
	return { openPage, page };
}
