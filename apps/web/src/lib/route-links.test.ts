import { describe, expect, test } from "bun:test";

import { appRoutes } from "./link-scan";
import {
	deadLinks,
	frameLinks,
	PRIVATE_ROUTES,
	pagesOutOfFrame,
	publicPages,
	SIGN_IN_ROUTES,
	siteLinks,
	unlinkedPages,
} from "./route-links";

const routes = appRoutes();
const links = siteLinks();
const pagePaths = routes
	.filter((route) => route.kind === "page")
	.map((route) => route.path);

describe("no lost pages", () => {
	test("the app folder is read", () => {
		expect(pagePaths).toContain("/");
		expect(pagePaths).toContain("/records/player/[steamId]");
		expect(publicPages(routes).length).toBeGreaterThan(10);
		expect(links.length).toBeGreaterThan(50);
	});

	test("every public page has a link to it", () => {
		const lost = unlinkedPages(routes, links);
		expect(
			lost,
			`No link leads to ${lost.join(", ")}. Link it from the page that owns it or from the system menu's Pages (MENU_PAGES, lib/site-links.ts), or list it in PRIVATE_ROUTES (lib/route-links.ts) with its reason.`
		).toEqual([]);
	});

	test("every public page with a fixed address is a tab or in the system menu", () => {
		const hidden = pagesOutOfFrame(routes);
		expect(
			hidden,
			`${hidden.join(", ")}: in no tab and not in the system menu, so no screen has a way in. Add it to MENU_PAGES (lib/site-links.ts), or to PRIVATE_ROUTES or SIGN_IN_ROUTES (lib/route-links.ts) with its reason.`
		).toEqual([]);
	});

	test("every link leads to a page, a handler, a redirect or a file", () => {
		const dead = deadLinks(routes, links);
		expect(
			dead,
			`These links lead to no page: ${dead.join("; ")}. Fix the link, or add the page or a redirect (next.config.ts).`
		).toEqual([]);
	});

	test("the system menu and the tabs lead to pages that exist", () => {
		const dead = frameLinks().filter(
			(href) => !routes.some((route) => route.pattern.test(href))
		);
		expect(dead).toEqual([]);
	});

	test("the admin portal is private, every page of it", () => {
		const paths = publicPages(routes).map((route) => route.path);
		expect(pagePaths.some((path) => path.startsWith("/admin/"))).toBe(true);
		expect(paths.filter((path) => path.startsWith("/admin"))).toEqual([]);
	});

	test("every reason names a page that exists", () => {
		const listed = [
			...Object.keys(PRIVATE_ROUTES),
			...Object.keys(SIGN_IN_ROUTES),
		];
		expect(listed.filter((path) => !pagePaths.includes(path))).toEqual([]);
		expect(
			Object.values({ ...PRIVATE_ROUTES, ...SIGN_IN_ROUTES }).every(
				(reason) => reason.length > 0
			)
		).toBe(true);
	});
});
