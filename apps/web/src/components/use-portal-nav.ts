"use client";

// Which portal screen is on show, and moving between them. Tab changes update
// the URL in place: the whole portal is one component, so a Next.js
// navigation would only remount it and refetch everything. Back and Forward
// restore the screen the URL stands for (portal-routes.ts).

import type { GameModeId, PlaylistId } from "@renown/game-data";
import type { Route } from "next";
import { useEffect, useState } from "react";

import { DEFAULT_PLAYLIST_ID, playlistRoute } from "./playlist-data";
import { locationState, SCENES, TAB_ROUTES } from "./portal/portal-routes";
import { PORTAL_GO_EVENT } from "./portal/store-nav";
import { scrollScreenTop } from "./shell/scroll";
import type { PortalTab } from "./shell/shell-tabs";

interface PortalNavOptions {
	initialMode: GameModeId;
	/** True for a page of the mission board; without it Play is the lobby. */
	initialOpen: boolean;
	initialPlaylist?: PlaylistId;
	initialTab: PortalTab;
}

function go(url: Route, title: string, replace = false) {
	if (window.location.pathname !== url) {
		if (replace) {
			window.history.replaceState(null, "", url);
		} else {
			window.history.pushState(null, "", url);
		}
	}
	document.title = `renown.tf - ${title}`;
}

export function usePortalNav({
	initialMode,
	initialOpen,
	initialPlaylist,
	initialTab,
}: PortalNavOptions) {
	const [tab, setTab] = useState<PortalTab>(initialTab);
	// Play has two screens: the lobby (the home page) and, a step in, the
	// mission board.
	const [lobby, setLobby] = useState(initialTab === "portal" && !initialOpen);
	const [playlistId, setPlaylistId] = useState<PlaylistId>(
		initialPlaylist ??
			(initialMode === "expedition" ? "expeditions" : DEFAULT_PLAYLIST_ID)
	);
	// The records screen on show: its path and query. Read from the address
	// once the page runs in the browser.
	const [recordsPath, setRecordsPath] = useState<string | null>(null);

	/** Opens the mission board on a playlist. */
	function openPlaylist(id: PlaylistId, replace = false) {
		setPlaylistId(id);
		setTab("portal");
		setLobby(false);
		go(playlistRoute(id), "Play", replace);
	}
	/** Opens a records screen: a board, a run, a merc or the hub. */
	function openRecords(href: string) {
		const { pathname, search } = window.location;
		if (`${pathname}${search}` !== href) {
			window.history.pushState(null, "", href);
		}
		document.title = `renown.tf - ${SCENES.records.title}`;
		setRecordsPath(href);
		// A new screen starts at the top; a filter or a page of the same
		// screen keeps its place.
		if (tab !== "records" || href.split("?")[0] !== pathname) {
			setTab("records");
			setLobby(false);
			scrollScreenTop();
		}
	}
	function openHome() {
		setTab("portal");
		setLobby(true);
		go("/", "Play");
	}
	function openTab(nextTab: PortalTab) {
		// Play is the lobby; the mission board opens from its order sheet.
		if (nextTab === "portal") {
			openHome();
			return;
		}
		if (nextTab === "records") {
			openRecords(TAB_ROUTES.records);
			return;
		}
		setTab(nextTab);
		setLobby(false);
		go(TAB_ROUTES[nextTab], SCENES[nextTab].title);
		scrollScreenTop();
	}

	useEffect(() => {
		function syncFromLocation() {
			const state = locationState(window.location.pathname);
			if (!state) {
				return;
			}
			setTab(state.tab);
			setLobby(state.lobby === true);
			if (state.playlist) {
				setPlaylistId(state.playlist);
			}
			if (state.tab === "records") {
				setRecordsPath(`${window.location.pathname}${window.location.search}`);
			}
		}
		// A link inside a screen to another one (store-nav.ts): the Store's
		// sections from the lobby or the Locker, the Locker from the Store.
		function onGo(event: Event) {
			const href = (event as CustomEvent<string>).detail;
			if (typeof href !== "string" || !href.startsWith("/")) {
				return;
			}
			const { hash, pathname, search } = window.location;
			const from = pathname;
			if (`${pathname}${search}${hash}` !== href) {
				window.history.pushState(null, "", href);
			}
			syncFromLocation();
			const state = locationState(window.location.pathname);
			if (state) {
				document.title = `renown.tf - ${SCENES[state.tab].title}`;
			}
			if (window.location.pathname !== from) {
				scrollScreenTop();
			}
		}
		window.addEventListener("popstate", syncFromLocation);
		window.addEventListener(PORTAL_GO_EVENT, onGo);
		return () => {
			window.removeEventListener("popstate", syncFromLocation);
			window.removeEventListener(PORTAL_GO_EVENT, onGo);
		};
	}, []);

	return {
		lobby,
		openHome,
		openPlaylist,
		openRecords,
		openTab,
		playlistId,
		recordsPath,
		setPlaylistId,
		tab,
	};
}
