import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { PLAYLIST_IDS } from "@renown/game-data";
import { opensNewTab } from "@renown/game-data/own-links";

import { titanPromoUrl } from "../components/notifications/titan-promo-data";
import { modeDocsUrl } from "../components/portal/mode-help-facts";
import { DOCS_URL, docsUrl, leavesSite, linkTarget, SITE_URL } from "./site";
import { DOCS_HREF, MENU_PAGES } from "./site-links";

// renown.tf and its field manual are one product (issue #119): a link
// between them stays in the tab, so Back works both ways. Only a third-party
// site may open a new tab.

const ROOT = join(import.meta.dir, "../../../..");
const SOURCE_DIRS = ["apps/web/src", "apps/fumadocs/src"];
const SOURCE_FILE = /\.(ts|tsx)$/;
const TEST_FILE = /\.test\.(ts|tsx)$/;
const BLANK = /target=["']_blank["']|target=\{["']_blank["']\}/g;
const HREF = /href=(?:"([^"]*)"|\{([^}]*)\})/g;
/** Names that hold one of our own addresses, on the site or in the manual. */
const OWN_NAMES =
	/\b(SITE_URL|DOCS_URL|DOCS_HREF|docsUrl|modeDocsUrl|siteUrl|MAIN_SITE_URL|MAIN_SITE_LINKS|BOARD_LINKS|SEASON_EVENT_LINK|UPDATE_PAGE|TITAN_URL|titanPromoUrl|alchemyDeployUrl)\b|renown\.tf|titan\.tf/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return entry.name === "node_modules" ? [] : sourceFiles(path);
		}
		return SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)
			? [path]
			: [];
	});
}

/** The href of each anchor that says target="_blank", as written. */
function blankHrefs(text: string): string[] {
	return [...text.matchAll(BLANK)].map((match) => {
		const start = text.lastIndexOf("<a", match.index);
		const tag = text.slice(start, match.index);
		const hrefs = [...tag.matchAll(HREF)];
		const last = hrefs.at(-1);
		return last?.[1] ?? last?.[2] ?? "";
	});
}

describe("own links stay in the tab", () => {
	test("the site and the manual get no target or rel", () => {
		for (const href of [
			SITE_URL,
			`${SITE_URL}/play`,
			DOCS_URL,
			DOCS_HREF,
			docsUrl("/docs/contracts"),
			...PLAYLIST_IDS.map((id) => modeDocsUrl(id)),
			titanPromoUrl(),
		]) {
			expect(leavesSite(href)).toBe(false);
			expect(linkTarget(href)).toEqual({});
		}
	});

	test("the system menu's own pages stay in the tab", () => {
		for (const link of MENU_PAGES.flatMap((group) => group.links)) {
			if (link.href.startsWith("/")) {
				expect(linkTarget(link.href)).toEqual({});
			}
		}
	});

	test("a third-party site opens a new tab", () => {
		expect(linkTarget("https://github.com/renowntf/renown")).toEqual({
			rel: "noopener noreferrer",
			target: "_blank",
		});
	});

	test('no anchor to our own sites is written with target="_blank"', () => {
		const wrong: string[] = [];
		for (const dir of SOURCE_DIRS) {
			for (const file of sourceFiles(join(ROOT, dir))) {
				const text = readFileSync(file, "utf8");
				for (const href of blankHrefs(text)) {
					const literal = href.startsWith("http") && !opensNewTab(href);
					if (href === "" || OWN_NAMES.test(href) || literal) {
						wrong.push(`${relative(ROOT, file)}: href=${href || "?"}`);
					}
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});
