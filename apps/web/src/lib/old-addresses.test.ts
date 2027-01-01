import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isPlaylistId, playlistPage } from "@renown/game-data";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";

import {
	MATCH_REDIRECTS,
	type OldAddress,
	PICK_REDIRECTS,
	PLAY_REDIRECTS,
	RUN_LINK_REDIRECTS,
} from "./old-addresses";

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
function serverRedirect(
	address: string,
	rules: readonly OldAddress[] = PLAY_REDIRECTS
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

describe("a run report with no run", () => {
	test("/match without ?runId= goes to Records for good; with one it stays", () => {
		const [rule] = MATCH_REDIRECTS;
		expect(MATCH_REDIRECTS).toHaveLength(1);
		expect(rule?.source).toBe("/match");
		expect(rule?.destination).toBe("/records");
		expect(rule?.permanent).toBe(true);
		// Next applies the rule only while the query has no runId, so the
		// game's /match?runId=<run> still opens the report.
		expect(rule?.missing).toEqual([{ key: "runId", type: "query" }]);
		expect(existsSync(join(APP, "match", "page.tsx"))).toBe(true);
	});

	test("next.config.ts serves the rule", () => {
		expect(readFileSync(NEXT_CONFIG, "utf8")).toContain("...MATCH_REDIRECTS,");
	});
});

describe("the run link the game writes in chat", () => {
	test("/m/<run> opens that run's report", () => {
		for (const run of ["mvm_decoy-1796000000", "cp_outpost-s1796000123"]) {
			expect(serverRedirect(`/m/${run}`, RUN_LINK_REDIRECTS)).toBe(
				`/match?runId=${run}`
			);
		}
		expect(serverRedirect("/m", RUN_LINK_REDIRECTS)).toBeNull();
		expect(serverRedirect("/match", RUN_LINK_REDIRECTS)).toBeNull();
	});

	test("next.config.ts serves the rule", () => {
		expect(readFileSync(NEXT_CONFIG, "utf8")).toContain(
			"...RUN_LINK_REDIRECTS,"
		);
	});
});

describe("a perk pick outside the game", () => {
	const [rule] = PICK_REDIRECTS;

	/** Whether Next applies the rule: every missing item must be absent. */
	function applies(search: string, userAgent: string): boolean {
		const query = new URLSearchParams(search);
		return (rule?.missing ?? []).every((item) =>
			item.type === "query"
				? !query.has(item.key)
				: !new RegExp(`^${item.value}$`).test(userAgent)
		);
	}

	test("a browser goes to the Gauntlet for good", () => {
		expect(PICK_REDIRECTS).toHaveLength(1);
		expect(rule?.source).toBe("/pick");
		expect(rule?.destination).toBe(playlistPage("gauntlet"));
		expect(rule?.permanent).toBe(true);
		expect(applies("", "Mozilla/5.0 (iPhone) Safari/604.1")).toBe(true);
	});

	test("the game's window keeps the pick", () => {
		expect(applies("?ingame=1", "Mozilla/5.0")).toBe(false);
		expect(
			applies(
				"",
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64; Valve Client/default/1) Chrome/126"
			)
		).toBe(false);
		expect(existsSync(join(APP, "pick", "page.tsx"))).toBe(true);
	});

	test("next.config.ts serves the rule", () => {
		expect(readFileSync(NEXT_CONFIG, "utf8")).toContain("...PICK_REDIRECTS,");
	});
});
