/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

import { SHELVES } from "../src/lib/home-shelves";
import {
	APP_DIR,
	docFiles,
	pageSlugs,
	pageUrls,
	readAppFile,
	readDoc,
} from "./docs-pages";

/*
 * Every way into a page leads to a page that exists: the links inside the
 * pages, the home shelves, the footer and the layout. The repo's internal
 * notes (docs/internal) are never part of the site.
 */

const MD_LINK = /\]\(([^)\s]+)\)/g;
const HREF = /href="([^"]+)"/g;
const SRC_DOCS_PATH = /["'`](\/docs\/[a-z0-9-]+)/g;
const SOURCE_EXTENSION = /\.(ts|tsx|mjs)$/;
const INTERNAL_PATH = /docs\/internal|\.\.\/\.\.\/docs/;

/** A link inside a page as a site path, or null when it leaves the manual. */
function sitePathOf(target: string): string | null {
	const path = target.split("#")[0] ?? "";
	if (path === "") {
		return null;
	}
	if (path.startsWith("./")) {
		return `/docs/${path.slice(2)}`;
	}
	if (path === "/docs" || path.startsWith("/docs/")) {
		return path;
	}
	return null;
}

function pageLinks(file: string): string[] {
	const text = readDoc(file);
	return [...text.matchAll(MD_LINK), ...text.matchAll(HREF)].map(
		(match) => match[1] ?? ""
	);
}

function sourceFiles(dir: URL): URL[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
		if (entry.isDirectory()) {
			return sourceFiles(url);
		}
		return SOURCE_EXTENSION.test(entry.name) ? [url] : [];
	});
}

describe("links between pages", () => {
	test("every link in a page to another page lands on a page that exists", () => {
		const broken = docFiles.flatMap((file) =>
			pageLinks(file)
				.map(sitePathOf)
				.filter((path): path is string => path !== null)
				.filter((path) => !pageUrls.has(path))
				.map((path) => `${file}: ${path}`)
		);
		expect(broken).toEqual([]);
	});

	test("every home shelf names pages that exist", () => {
		const missing = SHELVES.flatMap((shelf) =>
			shelf.slugs.filter((slug) => !pageSlugs.includes(slug))
		);
		expect(missing).toEqual([]);
	});

	test("every /docs path in the site's code (footer, layout, home) is a page", () => {
		const broken = sourceFiles(new URL("src/", APP_DIR)).flatMap((url) =>
			[...readFileSync(url, "utf8").matchAll(SRC_DOCS_PATH)]
				.map((match) => match[1] ?? "")
				.filter((path) => !pageUrls.has(path))
				.map((path) => `${url.pathname.split("/src/")[1]}: ${path}`)
		);
		expect(broken).toEqual([]);
	});
});

describe("the internal notes", () => {
	test("the site builds content/docs only", () => {
		const sourceTs = readAppFile("src/lib/source.ts");
		expect(sourceTs).toContain('dir: "content/docs"');
		for (const file of [
			"src/lib/source.ts",
			"source.config.ts",
			"next.config.mjs",
		]) {
			expect(readAppFile(file)).not.toMatch(INTERNAL_PATH);
		}
	});

	test("no published page links to docs/internal", () => {
		const linking = docFiles.filter((file) =>
			pageLinks(file).some((target) => target.includes("internal"))
		);
		expect(linking).toEqual([]);
	});
});

describe("the favicon", () => {
	test("is renown.tf's own mark (apps/web favicon.ico, byte for byte)", () => {
		const docs = readFileSync(new URL("src/app/favicon.ico", APP_DIR));
		const web = readFileSync(new URL("../web/src/app/favicon.ico", APP_DIR));
		expect(docs.equals(web)).toBe(true);
	});
});
