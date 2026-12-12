// The screens of the main menu, in the order the top bar and the keys (1 to
// 9, Q and E) follow. The phone's bar has its own five slots (shell-tabs.tsx).
// No markup here.

import { type SeasonalThemeId, seasonalThemeById } from "@renown/game-data";

import type { GlyphName } from "../portal/shared";

export type PortalTab =
	| "portal"
	| "loadout"
	| "inventory"
	| "records"
	| "contracts"
	| "pass"
	| "season"
	| "shop"
	// The match you are in, as it happens (/live). Not in the menu: the
	// match bar on every screen leads to it while a match is on.
	| "live";

export interface TabEntry {
	glyph: GlyphName;
	id: PortalTab;
	label: string;
}

export const TABS: readonly TabEntry[] = [
	// The holiday event's own tab, named after it, only while it runs. It
	// stands first: while an event is on, it is the news. Key 1 opens it then,
	// and Play and the rest move up one key.
	{ glyph: "tab-season", id: "season", label: "Event" },
	{ glyph: "tab-play", id: "portal", label: "Play" },
	// The season pass, its own screen right after Play (portal/pass-screen.tsx).
	{ glyph: "tab-pass", id: "pass", label: "Pass" },
	{ glyph: "tab-loadout", id: "loadout", label: "Loadout" },
	{ glyph: "tab-items", id: "inventory", label: "Items" },
	{ glyph: "tab-store", id: "shop", label: "Store" },
	{ glyph: "tab-contracts", id: "contracts", label: "Contracts" },
	{ glyph: "tab-records", id: "records", label: "Records" },
];

/** The holiday event's tab: on while the season wears a theme with an event
 * of its own (Smissmas so far), with the event's name as its label. */
export interface SeasonTab {
	label: string;
	on: boolean;
}

/** Themes that have an event screen. The Foundry is the plain season. */
const EVENT_THEMES: readonly SeasonalThemeId[] = ["winter"];

export const NO_SEASON_TAB: SeasonTab = { label: "Event", on: false };

export function seasonTab(themeId: unknown): SeasonTab {
	const theme = seasonalThemeById(themeId);
	if (!(theme && EVENT_THEMES.includes(theme.id))) {
		return NO_SEASON_TAB;
	}
	return { label: theme.seasonName ?? theme.label, on: true };
}

/** The tabs that are board pages (game-data board-kinds.ts): each shows
 *  only while its page is open. Stats was one until it became part of
 *  Records on 12 Dec 2026. */
export const RECORDS_TABS: readonly PortalTab[] = ["records"];

/** True on the event's screen once its tab is gone: after Smissmas, /event
 * would open a screen that no tab lights, so the portal shows Play instead.
 * Only the event's screen: Live has no tab on purpose. */
export function eventScreenGone(
	tab: PortalTab,
	shown: readonly TabEntry[]
): boolean {
	return tab === "season" && !shown.some((entry) => entry.id === "season");
}

/** The tabs the menu shows: all of them, but the event's only while one runs
 * and Records only while its page is open (`boards` lists the
 * open ones, use-board-tabs.ts). */
export function menuTabs(
	season: SeasonTab = NO_SEASON_TAB,
	boards: readonly PortalTab[] = []
): TabEntry[] {
	return TABS.filter(
		(entry) =>
			(entry.id !== "season" || season.on) &&
			(boards.includes(entry.id) || !RECORDS_TABS.includes(entry.id))
	).map((entry) =>
		entry.id === "season" ? { ...entry, label: season.label } : entry
	);
}
