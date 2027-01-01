// The rules that keep an open page on the deployed build, with no browser
// or React in them so they are tested on their own. The build check
// (lib/build-watch.ts) and the stale-code guard (lib/stale-code-guard.ts)
// run them.
//
// nextReload, isStaleCodeError and isBuiltCodeUrl use nothing outside
// their own body: the stale-code guard sends their text to the page as an
// inline script, which runs before any of the site's code.

import { PLAY_PATH } from "@renown/game-data";

/** The part of sessionStorage the guards use. */
export type ReloadMarks = Pick<Storage, "getItem" | "setItem">;

/**
 * Marks the reload for a newer build as done and answers true, or answers
 * false when this tab loaded again for that build before: a wrong answer of
 * /version.json never makes the page loop. Storage that cannot be written
 * (private mode on some browsers) answers false too.
 * The key is "renown-reload:deploy:<build>".
 */
export function claimReload(marks: ReloadMarks, build: string): boolean {
	const key = `renown-reload:deploy:${build}`;
	try {
		if (marks.getItem(key) !== null) {
			return false;
		}
		marks.setItem(key, String(Date.now()));
		return marks.getItem(key) !== null;
	} catch {
		return false;
	}
}

/**
 * How long a page of this build waits before it loads again because a file
 * of it did not load, in milliseconds, or null when it must stay as it is.
 * While a deploy swaps the site, the page that loads again can miss a file
 * too, so the first time is at once, then after 4 and after 15 seconds. A
 * file that stays missing never loops: three times in five minutes is all.
 * Storage that cannot be written answers null.
 * The key is "renown-reload:stale-code:<build>": when each one was due.
 */
export function nextReload(marks: ReloadMarks, build: string): number | null {
	const waits = [0, 4000, 15_000];
	const key = `renown-reload:stale-code:${build}`;
	try {
		const now = Date.now();
		const lately = (marks.getItem(key) ?? "")
			.split(",")
			.filter((due) => due !== "" && !(now - Number(due) > 300_000));
		const wait = waits[lately.length];
		if (wait === undefined) {
			return null;
		}
		marks.setItem(key, [...lately, now + wait].join(","));
		return marks.getItem(key) === null ? null : wait;
	} catch {
		return null;
	}
}

/**
 * Whether an error (or a rejection's reason, or an error's message) is code
 * of a build that is gone: what Next, webpack and the browsers say when a
 * chunk of code or styles could not be loaded.
 */
export function isStaleCodeError(error: unknown): boolean {
	const staleCode =
		// biome-ignore lint/performance/useTopLevelRegex: the guard's inline script runs this function's text alone
		/ChunkLoadError|Loading (?:CSS )?chunk [\w./-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;
	if (typeof error === "string") {
		return staleCode.test(error);
	}
	if (typeof error !== "object" || error === null) {
		return false;
	}
	const { message, name } = error as { message?: unknown; name?: unknown };
	return (
		name === "ChunkLoadError" ||
		(typeof message === "string" && staleCode.test(message))
	);
}

/** Whether a script or style that failed to load is the site's built code. */
export function isBuiltCodeUrl(url: string, origin: string): boolean {
	try {
		const parsed = new URL(url, origin);
		return (
			parsed.origin === origin && parsed.pathname.startsWith("/_next/static/")
		);
	} catch {
		return false;
	}
}

/** The deployed build in an answer of /version.json, or null. */
export function deployedBuild(answer: unknown): string | null {
	if (typeof answer !== "object" || answer === null) {
		return null;
	}
	const { build } = answer as { build?: unknown };
	return typeof build === "string" && build.length > 0 && build.length < 200
		? build
		: null;
}

/** Whether two addresses are one screen. The lobby has an address for each
 * playlist and changes it in place while a mission is picked. */
export function sameScreen(from: string, to: string): boolean {
	const lobby = (path: string) =>
		path === PLAY_PATH || path.startsWith(`${PLAY_PATH}/`);
	return from === to || (lobby(from) && lobby(to));
}

/** What the page is doing when a reload is waiting. */
export interface PageMoment {
	/** A text field, a menu or an editable area has the keyboard. */
	editing: boolean;
	/** The page is in the queue, a match was found or a server is ready. */
	held: boolean;
	/** The page has only just loaded and the player has not touched it. */
	justLoaded: boolean;
	/** The player has just moved to another screen of the site. */
	navigated: boolean;
	/** A form field holds typing that was not sent. */
	unsaved: boolean;
}

/**
 * The rule for a waiting reload: never while the player types, has typing
 * that was not sent, is in the queue or has a match on the way; otherwise
 * only when the player moves to another screen (which then loads in full
 * instead of in place) or the page has only just loaded. A tab left idle,
 * hidden or behind the game never loads again by itself. Nothing is shown
 * while it waits.
 */
export function shouldReloadNow(moment: PageMoment): boolean {
	if (moment.editing || moment.unsaved || moment.held) {
		return false;
	}
	return moment.justLoaded || moment.navigated;
}

/** Elements that take typing: the keyboard is in use while one has focus. */
export function isEditable(
	element: { isContentEditable?: boolean; tagName?: string } | null
): boolean {
	if (!element) {
		return false;
	}
	const tag = element.tagName?.toUpperCase();
	return (
		element.isContentEditable === true ||
		tag === "INPUT" ||
		tag === "TEXTAREA" ||
		tag === "SELECT"
	);
}
