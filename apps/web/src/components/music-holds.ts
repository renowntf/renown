// What keeps the menu music from playing (music.ts), as plain rules.
//
// - "control": no sound menu on the page. Music only plays where the menu
//   with its sound switch and Music slider can stop it (the portal's system
//   menu, music-box.tsx useMusicControl).
// - "game": the page is in TF2's MOTD window (lib/in-game.ts), where the
//   game's own sound plays. It stays for the whole visit; no click lets go.
// - "hidden": the tab is hidden.
// - "launch": TF2 is opening from the site. A click on the site lets go.
// - "match": the queue found a game, or the merc is in one (queue-holds.ts).
// - "page": a page the game shows in its window (/pick, /match).

import type { SoundSettings } from "./sound-settings";

export type MusicHold =
	| "control"
	| "game"
	| "hidden"
	| "launch"
	| "match"
	| "page";

/** The holds a click or key press lets go of. */
export const GESTURE_RELEASES: readonly MusicHold[] = ["launch"];

/** The holds before the page has said anything: no sound menu yet. */
export function firstHolds(): Set<MusicHold> {
	return new Set<MusicHold>(["control"]);
}

/** Whether the music should be playing. */
export function musicWanted(state: {
	allowed: boolean;
	holds: ReadonlySet<MusicHold>;
	settings: SoundSettings;
}): boolean {
	const { settings } = state;
	return (
		state.allowed &&
		state.holds.size === 0 &&
		!settings.muted &&
		settings.master > 0 &&
		settings.music > 0
	);
}
