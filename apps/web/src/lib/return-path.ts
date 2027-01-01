// The page a person was on when they had to sign in again, kept in this tab
// for a quarter of an hour. Every way to sign in reads it once and goes back
// there: the forms on /login, and the Play page Steam sends people to. The
// part of the page after the # comes too: a shelf of the Store, a slot of the
// Loadout.

import type { Route } from "next";

const KEY = "renown.return-path";
const KEEP_MS = 15 * 60_000;
/** A page of this site: one slash, then never a second one or a space. */
const OWN_PAGE = /^\/(?![/\\])\S*$/;

/** The page in what was kept, or null when it is too old or not ours. */
export function returnPathIn(kept: string | null, now: number): string | null {
	const [at, path] = kept?.split(" ") ?? [];
	const age = now - Number(at);
	return path && OWN_PAGE.test(path) && age >= 0 && age <= KEEP_MS
		? path
		: null;
}

/** Keeps the page on show, to come back to after the sign-in. */
export function keepReturnPath() {
	const { hash, pathname, search } = window.location;
	const page = `${pathname}${search}${hash}`;
	try {
		window.sessionStorage.setItem(KEY, `${Date.now()} ${page}`);
	} catch {
		// Private windows can refuse storage. The sign-in ends on Play then.
	}
}

/**
 * Keeps the page on show before its button goes to Steam. Play is where Steam
 * ends by itself, and where someone who enlists belongs, so a page kept
 * earlier must not win there. The sign-in page leaves what is kept: the page
 * that sent the person to it.
 */
export function keepPageForSteam() {
	const { pathname } = window.location;
	if (pathname === "/" || pathname === "/enlist") {
		takeReturnPath();
	} else if (pathname !== "/login") {
		keepReturnPath();
	}
}

/** The page to go back to, once. */
export function takeReturnPath(): Route | null {
	try {
		const kept = window.sessionStorage.getItem(KEY);
		window.sessionStorage.removeItem(KEY);
		return returnPathIn(kept, Date.now()) as Route | null;
	} catch {
		return null;
	}
}
