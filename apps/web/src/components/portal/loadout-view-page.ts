"use client";

// Which shelf of the Loadout is open: /loadout is the class page,
// /loadout#hat the Hats shelf, /loadout#taunts the taunt bar (shelves.ts).
// The browser's back button moves between them.
//
// /locker was the old name of the cosmetics shelves. It still opens here:
// /locker, /locker?kind=hat and /locker?item=<id> turn into /loadout#<kind>
// in the address bar, so no old link is lost.

import { useEffect, useState } from "react";
import { isShelfId, type ShelfId } from "./shelves";
import { PORTAL_GO_EVENT } from "./store-nav";

/** "class" is the nine mercs and their weapons; the rest are shelves. */
export type LoadoutPage = "class" | ShelfId;

const HASH_MARK = /^#/;

/** The page the address names, rewriting an old /locker address on the way. */
function pageOfLocation(): LoadoutPage {
	if (typeof window === "undefined") {
		return "class";
	}
	const { hash, pathname, search } = window.location;
	const path = pathname.replace(/\/+$/, "");
	if (path === "/locker") {
		const params = new URLSearchParams(search);
		const kind = params.get("kind");
		const shelf: ShelfId = isShelfId(kind) ? kind : "paint";
		const item = params.get("item");
		window.history.replaceState(
			window.history.state,
			"",
			`/loadout${item ? `?item=${encodeURIComponent(item)}` : ""}#${shelf}`
		);
		return shelf;
	}
	if (path !== "/loadout") {
		return "class";
	}
	const value = hash.replace(HASH_MARK, "");
	return isShelfId(value) ? value : "class";
}

/** Opens a Loadout page. */
export type OpenLoadoutPage = (next: LoadoutPage) => void;

/** The open Loadout page, and how to switch. */
export function useLoadoutPage(): {
	openPage: OpenLoadoutPage;
	page: LoadoutPage;
} {
	const [page, setPage] = useState<LoadoutPage>(pageOfLocation);
	useEffect(() => {
		const sync = () => {
			const path = window.location.pathname.replace(/\/+$/, "");
			if (path === "/locker" || path === "/loadout") {
				setPage(pageOfLocation());
			}
		};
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
		document.title = "renown.tf - Loadout";
	}
	return { openPage, page };
}
