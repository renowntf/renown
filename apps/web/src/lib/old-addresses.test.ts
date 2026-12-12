import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isPlaylistId, playlistPage } from "@renown/game-data";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";

import { PLAY_REDIRECTS } from "./old-addresses";

const APP = join(import.meta.dir, "..", "app");
const NEXT_CONFIG = join(import.meta.dir, "..", "..", "next.config.ts");
const PORTAL_ROUTES = join(
	import.meta.dir,
	"..",
	"components",
	"portal",
	"portal-routes.ts"
);

/** Where the server sends `address` under these rules, built by Next's own
 * redirect code (store-addresses.test.ts does the same). */
function serverRedirect(address: string): string | null {
	const url = new URL(address, "https://renown.tf");
	for (const rule of PLAY_REDIRECTS) {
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
		return `${parsedDestination.pathname}${query ? `?${query}` : ""}`;
	}
	return null;
}

describe("one address per playlist", () => {
	test("/expeditions goes to its Play page for good, query kept", () => {
		expect(serverRedirect("/expeditions")).toBe(playlistPage("expeditions"));
		expect(serverRedirect("/expeditions?party=abc")).toBe(
			`${playlistPage("expeditions")}?party=abc`
		);
		expect(serverRedirect("/play/expeditions")).toBeNull();
		expect(PLAY_REDIRECTS.every((rule) => rule.permanent)).toBe(true);
	});

	test("/expeditions has no page of its own any more", () => {
		// Source files, not the folder: a checkout can leave an empty one behind.
		expect(existsSync(join(APP, "expeditions", "page.tsx"))).toBe(false);
		expect(existsSync(join(APP, "expeditions", "opengraph-image.tsx"))).toBe(
			false
		);
		expect(isPlaylistId("expeditions")).toBe(true);
		expect(existsSync(join(APP, "play", "[playlist]", "page.tsx"))).toBe(true);
	});

	// Read as text: importing the router here would pull the shell into the
	// strict test type check.
	test("the portal router keeps no special case for the old address", () => {
		expect(readFileSync(PORTAL_ROUTES, "utf8")).not.toContain('"/expeditions"');
	});

	test("next.config.ts serves the rules", () => {
		expect(readFileSync(NEXT_CONFIG, "utf8")).toContain("...PLAY_REDIRECTS,");
	});
});
