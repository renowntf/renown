// A line for the top of the page (layout.tsx): marks <html data-merc> before
// anything is drawn when a merc was signed in here last. The session check
// ends after the first paint, so until then every page of a merc's own drew
// the sign-in strip and pushed its content down, then up again as the strip
// left (a layout shift). With the mark the strip stays out from the first
// paint (sign-in.css). use-merc-mark.ts takes the mark off once the check
// says nobody is signed in: the strip then shows.

/** Where offline.ts keeps the id of the player who was signed in last. */
export const LAST_PLAYER_KEY = "renown:offline:v2:last-player";
/** On <html> while the visitor is taken for a merc who is signed in. */
export const MERC_MARK = "data-merc";

export function mercBootScript(): string {
	const key = JSON.stringify(LAST_PLAYER_KEY);
	const mark = JSON.stringify(MERC_MARK);
	return `try{if(localStorage.getItem(${key}))document.documentElement.setAttribute(${mark},"")}catch(e){}`;
}

/** Whether the visitor is taken for a merc who is signed in. */
export function isMercMarked(): boolean {
	return document.documentElement.hasAttribute(MERC_MARK);
}

/** Follows the finished session check. */
export function markMerc(signedIn: boolean): void {
	document.documentElement.toggleAttribute(MERC_MARK, signedIn);
}
