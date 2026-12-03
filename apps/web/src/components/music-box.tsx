"use client";

// Mounted once, in the providers, beside the sound board. Tells the music
// player (music.ts) what the page is doing: the first click or key press,
// the season's theme, a hidden tab, TF2 opening, and the pages the game shows
// in its MOTD window, where the game's own sound is playing. Renders nothing.

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { LAUNCH_EVENT, type Launch } from "./launch";
import { allowMusic, holdMusic, setMusicTheme } from "./music";
import { useSeasonTheme } from "./season-theme";

/** Pages the game server opens inside TF2: the perk pick and the run report. */
const IN_GAME_PAGES = ["/pick", "/match"];

export function isInGamePage(pathname: string | null): boolean {
	return IN_GAME_PAGES.some(
		(page) => pathname === page || pathname?.startsWith(`${page}/`) === true
	);
}

export function MusicBox() {
	const pathname = usePathname();
	const { theme } = useSeasonTheme();

	useEffect(() => {
		setMusicTheme(theme);
	}, [theme]);

	useEffect(() => {
		holdMusic("page", isInGamePage(pathname));
	}, [pathname]);

	useEffect(() => {
		function onGesture() {
			// Back on the site after TF2 opened: the music comes back with it.
			holdMusic("launch", false);
			allowMusic();
		}
		function onVisibility() {
			holdMusic("hidden", document.hidden);
		}
		function onLaunch(event: Event) {
			if (!(event as CustomEvent<Launch>).detail?.preview) {
				holdMusic("launch", true);
			}
		}
		onVisibility();
		document.addEventListener("pointerdown", onGesture, true);
		document.addEventListener("keydown", onGesture, true);
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener(LAUNCH_EVENT, onLaunch);
		return () => {
			document.removeEventListener("pointerdown", onGesture, true);
			document.removeEventListener("keydown", onGesture, true);
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener(LAUNCH_EVENT, onLaunch);
		};
	}, []);

	return null;
}
