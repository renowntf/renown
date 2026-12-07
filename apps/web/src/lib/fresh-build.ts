// The rules that keep an open page on the deployed build, with no browser
// or React in them so they are tested on their own
// (components/fresh-build.tsx runs them).
//
// - A deploy: the page loads again, quietly and once per new build, at a
//   safe moment (shouldReloadNow).
// - Code of an older build that is gone from the site (a stale chunk): the
//   page loads again once, at once, since it is broken anyway.

/** The part of sessionStorage the guards use. */
export type ReloadMarks = Pick<Storage, "getItem" | "setItem">;

const MARK_PREFIX = "renown-reload:";

/** Why the page loads again, and for which build. */
export type ReloadReason =
	| { build: string; kind: "deploy" }
	| { build: string; kind: "stale-code" }
	| { build: string; kind: "old-worker" };

/** The sessionStorage key of a reload: one per reason and build. */
export function reloadKey(reason: ReloadReason): string {
	return `${MARK_PREFIX}${reason.kind}:${reason.build}`;
}

/**
 * Marks a reload as done and answers true, or answers false when it was
 * done before in this tab: a page that loads again for the same reason and
 * build stops there, so a broken file or a wrong answer never loops. Storage
 * that cannot be written (private mode on some browsers) answers false too.
 */
export function claimReload(marks: ReloadMarks, reason: ReloadReason): boolean {
	const key = reloadKey(reason);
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

/** What browsers and Next say when a chunk of code could not be loaded. */
const STALE_CODE =
	/ChunkLoadError|Loading (?:CSS )?chunk [\w./-]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

/** Whether an error (or a rejection's reason) is code of a build that is gone. */
export function isStaleCodeError(error: unknown): boolean {
	if (typeof error === "string") {
		return STALE_CODE.test(error);
	}
	if (typeof error !== "object" || error === null) {
		return false;
	}
	const { message, name } = error as { message?: unknown; name?: unknown };
	return (
		name === "ChunkLoadError" ||
		(typeof message === "string" && STALE_CODE.test(message))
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

/** What the page is doing when a reload is waiting. */
export interface PageMoment {
	/** A text field, a menu or an editable area has the keyboard. */
	editing: boolean;
	/** The page is in the queue, a match was found or a server is ready. */
	held: boolean;
	/** The tab is not shown (another tab, a minimised window). */
	hidden: boolean;
	/** The player has just moved to another screen of the site. */
	navigated: boolean;
}

/**
 * The rule for a waiting reload: never while the player types, is in the
 * queue or has a match on the way; otherwise when the tab is not shown, or
 * when the player moves to another screen (which loads that screen in full
 * instead of in place). Nothing is shown while it waits.
 */
export function shouldReloadNow(moment: PageMoment): boolean {
	if (moment.editing || moment.held) {
		return false;
	}
	return moment.hidden || moment.navigated;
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
