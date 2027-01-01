"use client";

// The keyboard, the way a game's menu has one: 1 to 9 open a screen, Q and E
// step to the screen before and after, Space presses the lobby's big button,
// and Escape goes back (to the lobby, and from the lobby to the system
// menu). Keys never fire while the player types, while a sheet or a menu is
// open, or with Ctrl, Alt or the Windows key held.

import { useEffect, useRef } from "react";

import { menuTabs, type PortalTab, type TabEntry } from "./tabs";

/** The lobby's one big button: Play, Find a game, Ready up, Join, Rejoin or
 * Live match. */
const BIG_BUTTON =
	'.lb [data-testid="play-button"]:not(:disabled), .lb [data-testid="queue-button"]:not(:disabled), .lb [data-testid="ready-button"]:not(:disabled), .lb [data-testid="rejoin-button"]:not(:disabled), .lb [data-testid="live-match-button"]';
/** Anything open that owns Escape and the letter keys while it is up. */
const SOMETHING_OPEN =
	'dialog[open], [role="menu"], [aria-expanded="true"], [aria-modal="true"]';

/** What a key does, worked out apart from the page so it can be tested. */
export type MenuKey =
	| { kind: "tab"; tab: PortalTab }
	| { kind: "back" }
	| { kind: "menu" }
	| { kind: "play" }
	| null;

export function menuKey(
	key: string,
	state: {
		lobby: boolean;
		tab: PortalTab;
		/** The tabs the menu shows; without the event's by default. */
		tabs?: readonly TabEntry[];
	}
): MenuKey {
	const tabs = state.tabs ?? menuTabs();
	if (key === "Escape") {
		return state.lobby ? { kind: "menu" } : { kind: "back" };
	}
	if (key === " ") {
		return state.lobby ? { kind: "play" } : null;
	}
	if (/^[1-9]$/.test(key)) {
		const entry = tabs[Number(key) - 1];
		return entry ? { kind: "tab", tab: entry.id } : null;
	}
	const step = { e: 1, q: -1 }[key.toLowerCase()];
	if (step === undefined) {
		return null;
	}
	const index = tabs.findIndex((entry) => entry.id === state.tab);
	const next = tabs[(index + step + tabs.length) % tabs.length];
	return next ? { kind: "tab", tab: next.id } : null;
}

/** One line of the system menu's key list. */
export interface MenuKeyRow {
	/** The word between two keys: "1 to 8", "Q and E". */
	join?: string;
	keys: readonly string[];
	what: string;
}

/** The key list for the tabs the menu shows now: the number keys end at the
 * last tab, so an event's tab or a closed Records page moves the end. */
export function menuKeyRows(tabs: readonly TabEntry[]): MenuKeyRow[] {
	return [
		{
			join: "to",
			keys: ["1", String(Math.min(tabs.length, 9))],
			what: "Open a screen",
		},
		{ join: "and", keys: ["Q", "E"], what: "Screen before, screen after" },
		{ keys: ["Space"], what: "Play, Find a game, Ready up, Join" },
		{ keys: ["Esc"], what: "Back to the lobby, then this menu" },
	];
}

function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.matches("input, textarea, select, [role='textbox']"))
	);
}

export function useMenuKeys(handlers: {
	/** False while something of the frame's own (a pass sheet) is open. */
	enabled: boolean;
	lobby: boolean;
	onBack: () => void;
	onMenu: () => void;
	onTab: (tab: PortalTab) => void;
	tab: PortalTab;
	tabs: readonly TabEntry[];
}) {
	// The listener is added once and reads the newest handlers.
	const latest = useRef(handlers);
	latest.current = handlers;
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			const now = latest.current;
			if (
				!now.enabled ||
				event.defaultPrevented ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				isTyping(event.target) ||
				document.querySelector(SOMETHING_OPEN)
			) {
				return;
			}
			// Space on a focused button is that button's own press, and on a
			// list that scrolls (the chat) it scrolls the list.
			if (
				event.key === " " &&
				event.target instanceof HTMLElement &&
				event.target.matches(
					"button, a, summary, [role='button'], [role='tab'], [tabindex='0']"
				)
			) {
				return;
			}
			const action = menuKey(event.key, now);
			if (!action) {
				return;
			}
			event.preventDefault();
			if (action.kind === "tab") {
				// The screen you are on stays; Play is the lobby (and the way
				// back to it from the mission board).
				if (action.tab !== now.tab || (action.tab === "portal" && !now.lobby)) {
					now.onTab(action.tab);
				}
			} else if (action.kind === "back") {
				now.onBack();
			} else if (action.kind === "menu") {
				now.onMenu();
			} else {
				document.querySelector<HTMLButtonElement>(BIG_BUTTON)?.click();
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
}

/** Escape opens the system menu, on a page with no screen to go back from
 *  (the admin portal). It stays with a field or anything open, as above. */
export function useEscapeMenu(onMenu: () => void) {
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (
				event.key !== "Escape" ||
				event.defaultPrevented ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				isTyping(event.target) ||
				document.querySelector(SOMETHING_OPEN)
			) {
				return;
			}
			event.preventDefault();
			onMenu();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onMenu]);
}
