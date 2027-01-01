// Every public page and every way in to it, in one place, so no page is
// lost: one nothing links to, or one only a script draws a link to. The
// test (route-links.test.ts) holds the site to three rules:
//   1. every public page has a link to it from somewhere else on the site;
//   2. every public page with a fixed address is a tab of the menu or in the
//      system menu's Pages, the two ways in that every screen has;
//   3. every link on the site leads to a page, a handler, a redirect or a
//      file that exists.
// A page that is private on purpose is in PRIVATE_ROUTES with its reason.
// Reads files only (link-scan.ts): no build, no browser, no requests.

import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { TAB_ROUTES } from "../components/portal/portal-routes";
import { AOT_REDIRECTS } from "./aot-addresses";
import {
	type AppRoute,
	appRoutes,
	type LinkContext,
	type LinkMention,
	linksIn,
	pathConstants,
	publicFileAt,
	sampleOf,
	sourceFiles,
} from "./link-scan";
import {
	COMMUNITY_REDIRECTS,
	LOCKER_REDIRECTS,
	MATCH_REDIRECTS,
	PICK_REDIRECTS,
	PLAY_REDIRECTS,
	RUN_LINK_REDIRECTS,
} from "./old-addresses";
import {
	BRAND_HREF,
	MENU_PAGES,
	REPORT_HREF,
	SUPPORT_HREF,
} from "./site-links";
import { STORE_REDIRECTS } from "./store-addresses";

/** Pages with no link on purpose, each with its one-line reason. */
export const PRIVATE_ROUTES: Readonly<Record<string, string>> = {
	"/account/discord":
		"Opened by the Discord bot's /link command, with its code.",
	"/account/security/preview": "Development preview; a 404 in production.",
	"/admin": "Staff only.",
	"/join/[code]": "A merc's call-up link, shared outside the site.",
	"/match": "The run report the game opens in the MOTD window (?runId=).",
	"/pick":
		"The perk pick the game opens in the MOTD window; a browser goes to the Gauntlet.",
	"/stats": "A permanent redirect to Records, where Stats went on 12 Dec 2026.",
	"/success": "Where the checkout returns a buyer, with the order.",
};

/** Whole sections that are private, every page under them included, and
 * why. Their own navigation links their pages. */
export const PRIVATE_SECTIONS: Readonly<Record<string, string>> = {
	"/admin":
		"Staff only; the admin portal's side menu and strips link its pages.",
};

function isPrivate(path: string): boolean {
	return (
		path in PRIVATE_ROUTES ||
		Object.keys(PRIVATE_SECTIONS).some((section) =>
			path.startsWith(`${section}/`)
		)
	);
}

/** Pages reached through signing in (the Sign in button, the account menu),
 * not from the tabs or the system menu. They still need a link (rule 1). */
export const SIGN_IN_ROUTES: Readonly<Record<string, string>> = {
	"/account": "The account menu, once signed in.",
	"/account/history": "The Account page.",
	"/account/security": "The Account page, and the admin door for staff.",
	"/account/tickets": "The Account page and the support chat.",
	"/login": "The Sign in button.",
	"/login/reset": "The Sign in page, while Renown sends mail.",
	"/private":
		"The Account page of a merc with a Renown Pass or a private server to join, and the link a host shares.",
};

/** Where links are written: the web app and the shared game data (Play
 * addresses, chat lines). */
const LINK_DIRS = ["apps/web/src", "packages/game-data/src"] as const;

/** Files that name addresses without linking to them, and why. */
export const NOT_LINK_SOURCES: Readonly<Record<string, string>> = {
	"apps/web/src/app/llms.txt/route.ts": "A list for language models.",
	"apps/web/src/app/manifest.ts": "The app manifest's shortcuts.",
	"apps/web/src/app/robots.ts": "Rules for crawlers.",
	"apps/web/src/app/sitemap.ts": "The sitemap for search engines.",
	"apps/web/src/components/json-ld.tsx": "Structured data, not links.",
	"apps/web/src/lib/link-scan.ts": "This check.",
	"apps/web/src/lib/route-links.ts": "This check.",
	"apps/web/src/lib/site.ts": "Page metadata (canonical addresses).",
};

/** A link in code: an href, a navigation call, or a value of a const or
 * function named as a link or a builder of one. */
const LINK_CONTEXT: LinkContext = {
	before:
		/(?:\b\w*(?:href|Href|HREF)\w*\s*[:=](?!=)[^;]*|\b(?:push|replace|redirect|permanentRedirect|assign|open)\(\s*|<Link[^>]*)$/,
	holder:
		/(?:Href|HREFS?|Route|ROUTES?|_LINKS?)$|^(?:playlistPage|watchMatchPath)$/,
};

/** Every redirect next.config.ts serves, but the docs' (SERVED_ELSEWHERE). */
export const REDIRECT_SOURCES: readonly string[] = [
	...AOT_REDIRECTS,
	...COMMUNITY_REDIRECTS,
	...LOCKER_REDIRECTS,
	...MATCH_REDIRECTS,
	...PICK_REDIRECTS,
	...PLAY_REDIRECTS,
	...RUN_LINK_REDIRECTS,
	...STORE_REDIRECTS,
].map((rule) => rule.source);

/** Addresses this app's files do not answer, and what does. */
export const SERVED_ELSEWHERE: Readonly<Record<string, string>> = {
	"/api": "The API server (proxy.ts passes /api on).",
	"/assets/maps": "Game art unpacked at build (tools/tf-assets), not in git.",
	"/assets/renown/robots/heads":
		"Robot head pictures made from game art, not in git.",
	"/assets/renown/upgrades":
		"Upgrade Station icons made from game art, not in git.",
	"/assets/renown/weapons": "Weapon pictures made from game art, not in git.",
	"/assets/tf2":
		"Game art and fonts unpacked at build (tools/tf-assets), not in git.",
	"/docs": "The docs site (next.config.ts redirects there).",
};

function linkSourceFiles(): string[] {
	return LINK_DIRS.flatMap(sourceFiles).filter(
		(file) => !(file in NOT_LINK_SOURCES)
	);
}

/** Every link in the source, with where it is written. */
export function siteLinks(): LinkMention[] {
	const files = linkSourceFiles();
	const constants = pathConstants(files);
	return files.flatMap((file) => linksIn(file, LINK_CONTEXT, constants));
}

/** The public pages: every page but the private ones. */
export function publicPages(
	routes: readonly AppRoute[] = appRoutes()
): AppRoute[] {
	return routes.filter(
		(route) => route.kind === "page" && !isPrivate(route.path)
	);
}

function matches(route: AppRoute, path: string): boolean {
	return route.pattern.test(sampleOf(path));
}

/** Rule 1: the public pages that no tab, system menu link or link from another
 * page's code leads to. */
export function unlinkedPages(
	routes: readonly AppRoute[] = appRoutes(),
	links: readonly LinkMention[] = siteLinks()
): string[] {
	const frame = frameLinks();
	return publicPages(routes)
		.filter((route) => route.path !== "/")
		.filter((route) => !frame.some((href) => matches(route, href)))
		.filter(
			(route) =>
				!links.some(
					(link) =>
						matches(route, link.path) && !link.file.startsWith(`${route.dir}/`)
				)
		)
		.map((route) => route.path);
}

/** The addresses in every page's HTML: the menu's tabs and the system menu. */
export function frameLinks(): string[] {
	return [
		...Object.values(TAB_ROUTES),
		...MENU_PAGES.flatMap((group) => group.links.map((link) => link.href)),
		BRAND_HREF,
		REPORT_HREF,
		SUPPORT_HREF,
	].filter((href) => href.startsWith("/"));
}

/** Rule 2: the public pages with a fixed address that neither a tab nor the
 * system menu links to. */
export function pagesOutOfFrame(
	routes: readonly AppRoute[] = appRoutes()
): string[] {
	const frame = frameLinks();
	return publicPages(routes)
		.filter((route) => route.path !== "/" && !route.path.includes("["))
		.filter((route) => !(route.path in SIGN_IN_ROUTES))
		.filter((route) => !frame.some((href) => matches(route, href)))
		.map((route) => route.path);
}

function redirected(path: string): boolean {
	const sample = sampleOf(path);
	return (
		Object.keys(SERVED_ELSEWHERE).some(
			(prefix) => sample === prefix || sample.startsWith(`${prefix}/`)
		) ||
		REDIRECT_SOURCES.some(
			(source) =>
				getPathMatch(source, { removeUnnamedParams: true, strict: true })(
					sample
				) !== false
		)
	);
}

/** Rule 3: the links that lead nowhere, as "path (file:line)". */
export function deadLinks(
	routes: readonly AppRoute[] = appRoutes(),
	links: readonly LinkMention[] = siteLinks()
): string[] {
	return links
		.filter(
			(link) =>
				!(
					routes.some((route) => matches(route, link.path)) ||
					redirected(link.path) ||
					publicFileAt(link.path)
				)
		)
		.map((link) => `${link.path} (${link.at})`);
}
