// The portal's screens and their addresses: each tab's name and line, its URL,
// and the screen a URL stands for, so Back and Forward restore it. No markup.

import {
	DEFAULT_PLAYLIST_ID,
	isPlaylistId,
	PLAY_PATH,
	type PlaylistId,
	playlistById,
} from "@renown/game-data";
import type { Route } from "next";

import { SITE_NAME } from "../../lib/site";
import type { PortalTab } from "../shell/shell-tabs";

/** Each tab's name, for screen readers (the lit tab shows it on screen), and
 * its one line. The window title is windowTitle below. */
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
	live: {
		line: "Every public match as it happens, and yours",
		title: "Live match",
	},
	loadout: {
		line: "Everything you own, and what you wear",
		title: "Loadout",
	},
	pass: {
		line: "The season's levels and their rewards",
		title: "Season pass",
	},
	portal: {
		line: "The invasion has started",
		title: "Play",
	},
	records: {
		line: "Leaderboards, records and your achievements",
		title: "Records",
	},
	season: {
		line: "The holiday event: its contracts and what they pay",
		title: "Smissmas",
	},
	shop: {
		line: "Cosmetics, taunts and spells, never power",
		title: "Store",
	},
};

export const TAB_ROUTES: Readonly<Record<PortalTab, Route>> = {
	contracts: "/contracts",
	inventory: "/items",
	live: "/live",
	loadout: "/loadout",
	pass: "/pass",
	portal: PLAY_PATH,
	records: "/records",
	season: "/event",
	shop: "/mann-co",
};

/** The leaderboards on Records, where Stats sent its visitors until 12 Dec
 *  2026 (the "Top mercs" link). */
export const LEADERBOARDS_ROUTE = "/records?view=leaderboards" as Route;

export type LocationState = {
	/** The playlist a Play address chooses in the lobby. */
	playlist?: PlaylistId;
	tab: PortalTab;
};

/** The screen a URL stands for, so Back and Forward restore it. Every Play
 * address (/, /play, /play/<playlist>) is the lobby. */
export function locationState(pathname: string): LocationState | null {
	const path = pathname.replace(/\/+$/, "") || "/";
	if (path === "/") {
		return { tab: "portal" };
	}
	if (path === PLAY_PATH) {
		return { playlist: DEFAULT_PLAYLIST_ID, tab: "portal" };
	}
	// Every records screen (a board, a run, a merc) is the Records tab.
	if (path === "/records" || path.startsWith("/records/")) {
		return { tab: "records" };
	}
	// A public match on the watch page (/live/<serverId>) is the Live tab.
	if (/^\/live\/[A-Za-z0-9_-]{1,64}$/.test(path)) {
		return { tab: "live" };
	}
	// /locker was the old name of the Loadout's cosmetics shelves.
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

/** The pages whose own title says more than the tab's name. */
const PAGE_TITLES: Partial<Record<PortalTab, string>> = {
	contracts: "MvM contracts",
	portal: "Play Mann vs. Machine",
	season: "Smissmas event",
};

/** The window title of a portal address: the one its page has on a fresh load
 * (the TITLE in app/<page>/page.tsx), so moving between screens and a refresh
 * read the same. A board, a run or a merc under Records reads "Records",
 * because its own name comes with its data. */
export function windowTitle(pathname: string): string {
	const path = pathname.replace(/\/+$/, "") || "/";
	const state = locationState(path);
	if (path === "/" || !state) {
		return SITE_NAME;
	}
	let title = PAGE_TITLES[state.tab] ?? SCENES[state.tab].title;
	if (state.playlist && path !== PLAY_PATH) {
		title = `${playlistById(state.playlist).label}, co-op MvM`;
	} else if (state.tab === "live" && path !== TAB_ROUTES.live) {
		title = "Watch a live match";
	}
	return `${title} | ${SITE_NAME}`;
}

/** Whether arriving on a playlist's Play address opens the mission picker
 * over the lobby: yes for every playlist of missions to pick from, no for a
 * drop-in one (Expeditions), whose order sheet lists its live servers. */
export function opensMissionPicker(playlist: PlaylistId): boolean {
	return playlistById(playlist).dropIn !== true;
}
