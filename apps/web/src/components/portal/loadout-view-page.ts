"use client";

// Which page of the Loadout is open: /loadout is the class page, /locker the
// Locker, and /locker?kind=hat opens the Locker on that kind of item. The
// browser's back button moves between them.

import { useEffect, useState } from "react";

import type { CosmeticKind } from "../cosmetics/types";
import { COSMETIC_KINDS } from "../cosmetics/types";

export type LoadoutPage = "class" | "locker";

/** /locker opens the Locker page of the Loadout; /loadout the class page. */
function pageOfPath(): LoadoutPage {
	return typeof window !== "undefined" &&
		window.location.pathname.replace(/\/+$/, "") === "/locker"
		? "locker"
		: "class";
}

/** /locker?kind=hat opens the Locker on that kind of item. */
function kindOfLink(): CosmeticKind {
	if (typeof window === "undefined") {
		return "paint";
	}
	const kind = new URLSearchParams(window.location.search).get("kind");
	return (COSMETIC_KINDS as readonly string[]).includes(kind ?? "")
		? (kind as CosmeticKind)
		: "paint";
}

/** Opens a Loadout page, optionally on one kind of Locker item. */
export type OpenLoadoutPage = (next: LoadoutPage, kind?: CosmeticKind) => void;

/** The open Loadout page, the Locker's starting kind, and how to switch. */
export function useLoadoutPage(): {
	lockerKind: CosmeticKind;
	openPage: OpenLoadoutPage;
	page: LoadoutPage;
} {
	const [page, setPage] = useState<LoadoutPage>(pageOfPath);
	const [lockerKind, setLockerKind] = useState<CosmeticKind>(kindOfLink);
	useEffect(() => {
		const sync = () => {
			const path = window.location.pathname.replace(/\/+$/, "");
			if (path === "/locker" || path === "/loadout") {
				setPage(pageOfPath());
			}
		};
		window.addEventListener("popstate", sync);
		return () => window.removeEventListener("popstate", sync);
	}, []);
	function openPage(next: LoadoutPage, kind?: CosmeticKind) {
		if (kind) {
			setLockerKind(kind);
		}
		setPage(next);
		const url = next === "locker" ? "/locker" : "/loadout";
		if (window.location.pathname !== url) {
			window.history.pushState(null, "", url);
		}
		document.title = `renown.tf - ${next === "locker" ? "Locker" : "Loadout"}`;
	}
	return { lockerKind, openPage, page };
}
