// Whether this browser is TF2's MOTD window, the in-game browser the game
// server opens the site in. Two signs, either one is enough:
// - `?ingame=1` on the first page: every MOTD sign-in lands with it
//   (packages/auth steam-openid-verify.ts, MOTD_FLAG);
// - the window's user agent, which says "Valve Client/" (Steam's HTML
//   surface, as the MOTD sign-ins on renown.tf report it:
//   "Mozilla/5.0 (Windows NT 10.0; Win64; x64; Valve Client/default/<n>)
//   ... Chrome/126 ..."). That covers the public page the plugin opens when
//   a ticket fails, which has no flag. The Steam client's own browser says
//   "Valve Steam Client" and the overlay "Valve Steam GameOverlay"; neither
//   matches.
// Once seen, it holds for the rest of the window's visit (session storage
// and this page's memory), so links and clicks inside the window keep it.

export const IN_GAME_PARAM = "ingame";
const IN_GAME_KEY = "renown:in-game";
const GAME_WINDOW_AGENT = /\bValve Client\//;

export function isGameWindowAgent(userAgent: string): boolean {
	return GAME_WINDOW_AGENT.test(userAgent);
}

export function asksInGame(search: string): boolean {
	return new URLSearchParams(search).get(IN_GAME_PARAM) === "1";
}

/** Whether a page view is in the game's window, from what it can see. */
export function seesInGame(view: {
	remembered: boolean;
	search: string;
	userAgent: string;
}): boolean {
	return (
		view.remembered ||
		asksInGame(view.search) ||
		isGameWindowAgent(view.userAgent)
	);
}

let known = false;

function remembered(): boolean {
	try {
		return window.sessionStorage.getItem(IN_GAME_KEY) === "1";
	} catch {
		return false;
	}
}

/** Reads the signs once per page view and keeps a yes for the visit. */
export function detectInGame(): boolean {
	if (known || typeof window === "undefined") {
		return known;
	}
	known = seesInGame({
		remembered: remembered(),
		search: window.location.search,
		userAgent: window.navigator.userAgent,
	});
	if (known) {
		try {
			window.sessionStorage.setItem(IN_GAME_KEY, "1");
		} catch {
			// No storage: this page's memory still holds it until a reload.
		}
	}
	return known;
}
