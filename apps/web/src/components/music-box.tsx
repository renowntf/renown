"use client";

// Mounted once, in the providers, beside the sound board. Tells the music
// player (music.ts) what the page is doing: the first click or key press,
// the season's theme, a hidden tab, TF2 opening, the pages the game shows
// in its MOTD window, and a visit inside that window (lib/in-game.ts), where
// the game's own sound is playing. Renders nothing.

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { detectInGame } from "@/lib/in-game";

import { LAUNCH_EVENT, type Launch } from "./launch";
import {
	allowMusic,
	holdMusic,
	setMusicTheme,
	showMusicControl,
} from "./music";
import { GESTURE_RELEASES } from "./music-holds";
import { useSeasonTheme } from "./season-theme";
import { SOUND_START_MS } from "./sound";

/** Pages the game server opens inside TF2: the perk pick and the run report. */
const IN_GAME_PAGES = ["/pick", "/match"];

export function isInGamePage(pathname: string | null): boolean {
	return IN_GAME_PAGES.some(
		(page) => pathname === page || pathname?.startsWith(`${page}/`) === true
	);
}

// Read as the code loads, before any page script can tidy the address bar.
if (detectInGame()) {
	holdMusic("game", true);
}

/** For a sound menu that can stop the music: music may play while it is on
 * the page (the portal's system menu button). */
export function useMusicControl() {
	useEffect(() => showMusicControl(), []);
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
		if (detectInGame()) {
			holdMusic("game", true);
		}
		function onGesture() {
			// Back on the site after TF2 opened: the music comes back with it.
			// The game window's hold stays: a click there is not that.
			for (const reason of GESTURE_RELEASES) {
				holdMusic(reason, false);
			}
			// After the page has answered the press, as the sounds do.
			window.setTimeout(allowMusic, SOUND_START_MS);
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
