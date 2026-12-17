"use client";

// The boss and the details tab on show, kept in the address
// (fight-place.ts). Picking a boss is a step of its own, so Back returns to
// the boss before it; opening or closing the details changes the step the
// merc is on, so Back never walks through tabs they looked at.

import { useSyncExternalStore } from "react";

import { PORTAL_GO_EVENT } from "../portal/store-nav";
import { type MoreTab, placeUrl, readPlace } from "./fight-place";

const listeners = new Set<() => void>();

function tell() {
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	// The portal changes the address in its own listener, so read it after.
	const later = () => {
		window.setTimeout(listener, 0);
	};
	listeners.add(listener);
	window.addEventListener("popstate", listener);
	window.addEventListener(PORTAL_GO_EVENT, later);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("popstate", listener);
		window.removeEventListener(PORTAL_GO_EVENT, later);
	};
}

function here() {
	const { hash, pathname, search } = window.location;
	return `${pathname}${search}${hash}`;
}

/** Puts a boss on the stage (null is the first one) and closes the details. */
function pickBoss(boss: string | null) {
	const next = placeUrl(window.location.href, { boss, more: null });
	if (next !== here()) {
		window.history.pushState(null, "", next);
		tell();
	}
}

/** Opens a details tab, or closes the details with null. */
function openMore(more: MoreTab | null) {
	const next = placeUrl(window.location.href, { more });
	if (next !== here()) {
		window.history.replaceState(window.history.state, "", next);
		tell();
	}
}

export function useFightPlace() {
	const search = useSyncExternalStore(
		subscribe,
		() => window.location.search,
		() => ""
	);
	return { ...readPlace(search), openMore, pickBoss };
}
