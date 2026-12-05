// The portal's screens and their addresses: each tab's name and line, its URL,
// and the screen a URL stands for, so Back and Forward restore it. No markup.

import { isPlaylistId, type PlaylistId } from "@renown/game-data";
import type { Route } from "next";

import { DEFAULT_PLAYLIST_ID } from "../playlist-data";
import type { PortalTab } from "../shell/shell-tabs";

/** Each tab's name, for the window title and screen readers (the lit tab
 * shows it on screen), and its one line. */
export const SCENES: Readonly<
	Record<PortalTab, { line: string; title: string }>
> = {
	contracts: {
		line: "Objectives and pay",
		title: "Contracts",
	},
	inventory: {
		line: "Your backpack",
		title: "Items",
	},
	loadout: {
		line: "Nine mercs, three slots",
		title: "Loadout",
	},
	portal: {
		line: "The invasion has started",
		title: "Play",
	},
	shop: {
		line: "Mann Co. cosmetics, never power",
		title: "Store",
	},
	records: {
		line: "World records and personal bests",
		title: "Records",
	},
	season: {
		line: "The holiday event: its contracts and what they pay",
		title: "Smissmas",
	},
	stats: { line: "Public records", title: "Stats" },
};

export const TAB_ROUTES: Readonly<Record<PortalTab, Route>> = {
	contracts: "/contracts",
	inventory: "/items",
	loadout: "/loadout",
	portal: "/play",
	records: "/records",
	season: "/event",
	shop: "/mann-co",
	stats: "/stats",
};

export type LocationState = {
	/** True for the home lobby; the other Play screen is the mission board. */
	lobby?: boolean;
	playlist?: PlaylistId;
	tab: PortalTab;
};

/** The screen a URL stands for, so Back and Forward restore it. */
export function locationState(pathname: string): LocationState | null {
	const path = pathname.replace(/\/+$/, "") || "/";
	if (path === "/") {
		return { lobby: true, tab: "portal" };
	}
	if (path === "/play") {
		return { playlist: DEFAULT_PLAYLIST_ID, tab: "portal" };
	}
	if (path === "/expeditions") {
		return { playlist: "expeditions", tab: "portal" };
	}
	// Every records screen (a board, a run, a merc) is the Records tab.
	if (path === "/records" || path.startsWith("/records/")) {
		return { tab: "records" };
	}
	// The Locker is a page of the Loadout tab.
	if (path === "/locker") {
		return { tab: "loadout" };
	}
	const playMatch = path.match(/^\/play\/([a-z]+)$/);
	if (playMatch && isPlaylistId(playMatch[1])) {
		return { playlist: playMatch[1], tab: "portal" };
	}
	const tab = (Object.keys(TAB_ROUTES) as PortalTab[]).find(
		(key) => key !== "portal" && TAB_ROUTES[key] === path
	);
	return tab ? { tab } : null;
}
