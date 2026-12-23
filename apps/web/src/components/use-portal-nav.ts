"use client";

// Which portal screen is on show, and moving between them. Tab changes update
// the URL in place: the whole portal is one component, so a Next.js
// navigation would only remount it and refetch everything. Back and Forward
// restore the screen the URL stands for (portal-routes.ts).

import {
	DEFAULT_PLAYLIST_ID,
	type GameModeId,
	type PlaylistId,
	playlistPath,
} from "@renown/game-data";
import { entryMarks } from "@renown/ui/lib/back-entry";
import type { Route } from "next";
import { useEffect, useState } from "react";

import { locationState, SCENES, TAB_ROUTES } from "./portal/portal-routes";
import { PORTAL_GO_EVENT } from "./portal/store-nav";
import { scrollScreenTop } from "./shell/scroll";
import type { PortalTab } from "./shell/shell-tabs";

interface PortalNavOptions {
	initialMode: GameModeId;
	/** The playlist a Play address (/play/<playlist>) chooses in the lobby. */
	initialPlaylist?: PlaylistId;
	initialTab: PortalTab;
}

function go(url: Route, title: string) {
	if (window.location.pathname !== url) {
		window.history.pushState(null, "", url);
	}
	document.title = `renown.tf - ${title}`;
}

export function usePortalNav({
	initialMode,
	initialPlaylist,
	initialTab,
}: PortalNavOptions) {
	const [tab, setTab] = useState<PortalTab>(initialTab);
	// Play is the lobby (the home page); its mission picker is a dialog over
	// it (lobby-view.tsx), never a screen of its own.
	const lobby = tab === "portal";
	const [playlistId, setPlaylistId] = useState<PlaylistId>(
		initialPlaylist ??
			(initialMode === "expedition" ? "expeditions" : DEFAULT_PLAYLIST_ID)
	);
	// The records screen on show: its path and query. Read from the address
	// once the page runs in the browser.
	const [recordsPath, setRecordsPath] = useState<string | null>(null);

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
			scrollScreenTop();
		}
	}
	/** Chooses a playlist in the lobby. On a Play address the address follows
	 * in place, so a refresh comes back to the same playlist. */
	function choosePlaylist(id: PlaylistId) {
		setPlaylistId(id);
		const path = playlistPath(id);
		const here = locationState(window.location.pathname);
		if (here?.playlist && window.location.pathname !== path) {
			window.history.replaceState(entryMarks(), "", path);
		}
	}
	function openHome() {
		setTab("portal");
		go("/", "Play");
	}
	function openTab(nextTab: PortalTab) {
		// Play is the lobby; the mission picker opens over it.
		if (nextTab === "portal") {
			openHome();
			return;
		}
		if (nextTab === "records") {
			openRecords(TAB_ROUTES.records);
			return;
		}
		setTab(nextTab);
		go(TAB_ROUTES[nextTab], SCENES[nextTab].title);
		scrollScreenTop();
	}

	useEffect(() => {
		// The old ways to the pass sheet (/?pass=season, /#pass) land on the
		// Pass tab.
		const old = window.location;
		if (
			old.hash === "#pass" ||
			new URLSearchParams(old.search).get("pass") === "season"
		) {
			setTab("pass");
			window.history.replaceState(null, "", TAB_ROUTES.pass);
		}
		function syncFromLocation() {
			const state = locationState(window.location.pathname);
			if (!state) {
				return;
			}
			setTab(state.tab);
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

	/** The records address on screen: the last one opened, or the page's own.
	 *  Until the browser has taken over, `asked`: the one the server drew. */
	function recordsAt(hydrated: boolean, asked: string): string {
		if (recordsPath !== null) {
			return recordsPath;
		}
		return hydrated
			? `${window.location.pathname}${window.location.search}`
			: asked;
	}

	return {
		lobby,
		openHome,
		openRecords,
		openTab,
		playlistId,
		recordsAt,
		setPlaylistId: choosePlaylist,
		tab,
	};
}
