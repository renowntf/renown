import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";

import { SHELVES, shelfOfHash } from "../components/portal/shelves";
import { LOCKER_REDIRECTS, type OldAddress } from "./old-addresses";
import { STORE_REDIRECTS, STORE_SHELF_NAMES } from "./store-addresses";

const APP = join(import.meta.dir, "..", "app");
const NEXT_CONFIG = join(import.meta.dir, "..", "..", "next.config.ts");

/** Where the server sends `address` under these rules, matched and built by
 * Next's own redirect code (the first rule whose source matches wins; the
 * request's query rides along). The dev build answered the same Location
 * headers (curl -sI, 9 Dec). Rules with has/missing are not used here. */
function serverRedirect(
	rules: readonly OldAddress[],
	address: string
): string | null {
	const url = new URL(address, "https://renown.tf");
	for (const rule of rules) {
		const params = getPathMatch(rule.source, {
			removeUnnamedParams: true,
			strict: true,
		})(url.pathname);
		if (!params) {
			continue;
		}
		const { parsedDestination } = prepareDestination({
			appendParamsToQuery: false,
			destination: rule.destination,
			params,
			query: Object.fromEntries(url.searchParams),
		});
		const query = new URLSearchParams(
			parsedDestination.query as Record<string, string>
		).toString();
		return `${parsedDestination.pathname}${query ? `?${query}` : ""}${parsedDestination.hash}`;
	}
	return null;
}

/** True when the site has a page at `pathname` (app/<path>/page.tsx). */
function hasPage(pathname: string): boolean {
	return existsSync(
		join(APP, ...pathname.split("/").filter(Boolean), "page.tsx")
	);
}

describe("old /store addresses reach the Store", () => {
	test("/store goes to the Store with its query", () => {
		expect(serverRedirect(STORE_REDIRECTS, "/store")).toBe("/mann-co");
		expect(serverRedirect(STORE_REDIRECTS, "/store?ref=discord")).toBe(
			"/mann-co?ref=discord"
		);
	});

	test("/store/<shelf> opens that shelf, query kept", () => {
		expect(serverRedirect(STORE_REDIRECTS, "/store/taunts")).toBe(
			"/mann-co#taunts"
		);
		expect(serverRedirect(STORE_REDIRECTS, "/store/hat?item=x")).toBe(
			"/mann-co?item=x#hat"
		);
		expect(serverRedirect(STORE_REDIRECTS, "/store/mann-co")).toBe(
			"/mann-co#mann-co"
		);
	});

	test("any other address under /store goes to the Store", () => {
		expect(serverRedirect(STORE_REDIRECTS, "/store/nothing")).toBe("/mann-co");
		expect(serverRedirect(STORE_REDIRECTS, "/store/a/b?c=d")).toBe(
			"/mann-co?c=d"
		);
		expect(serverRedirect(STORE_REDIRECTS, "/mann-co")).toBeNull();
		expect(serverRedirect(STORE_REDIRECTS, "/stores")).toBeNull();
	});

	test("every shelf the Store reads has a /store/<shelf> address", () => {
		for (const shelf of SHELVES) {
			expect(STORE_SHELF_NAMES).toContain(shelf.id);
		}
		for (const name of STORE_SHELF_NAMES) {
			// The Store reads #mann-co itself; every other name through
			// shelfOfHash (store-view.tsx).
			expect(name === "mann-co" || shelfOfHash(`#${name}`) !== null).toBe(true);
			expect(serverRedirect(STORE_REDIRECTS, `/store/${name}`)).toBe(
				`/mann-co#${name}`
			);
		}
	});

	test("every old address lands on a page that exists", () => {
		for (const rule of [...STORE_REDIRECTS, ...LOCKER_REDIRECTS]) {
			const { pathname } = new URL(rule.destination, "https://renown.tf");
			expect({ page: hasPage(pathname), pathname }).toEqual({
				page: true,
				pathname,
			});
		}
		expect(hasPage("/store")).toBe(false);
	});

	test("next.config.ts serves the /store rules", () => {
		const config = readFileSync(NEXT_CONFIG, "utf8");
		expect(config).toContain(
			'import { STORE_REDIRECTS } from "./src/lib/store-addresses";'
		);
		expect(config).toContain("...STORE_REDIRECTS,");
	});
});
