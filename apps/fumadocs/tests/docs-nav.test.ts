/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Item, Node } from "fumadocs-core/page-tree";
import { loader } from "fumadocs-core/source";

import { docFiles, pageSlugs, readAppFile, readDoc } from "./docs-pages";

// Builds the sidebar the way the docs site does, from the real files in
// content/docs, so a page missing from meta.json or a renamed file shows up.

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const TITLE_LINE = /^title:\s*(.+)$/m;
// "---Title---" entries are sidebar separators and "..." pulls in every page not listed
const SEPARATOR = /^---.*---$/;
// "...api" pulls in the API reference: the pages lib/source.ts makes from the
// OpenAPI document, not files in content/docs.
const API_REFERENCE = "...api";

function frontmatterTitle(text: string): string | undefined {
	const block = text.match(FRONTMATTER);
	return block?.[1]?.match(TITLE_LINE)?.[1]?.trim();
}

const meta = JSON.parse(readDoc("meta.json")) as {
	pages: string[];
	title: string;
};
const listedPages = meta.pages.filter(
	(page) => !SEPARATOR.test(page) && page !== "..." && page !== API_REFERENCE
);

const source = loader({
	baseUrl: "/docs",
	source: {
		files: [
			{ data: meta, path: "meta.json", type: "meta" as const },
			...docFiles.map((name) => ({
				data: { title: frontmatterTitle(readDoc(name)) },
				path: name,
				type: "page" as const,
			})),
		],
	},
});

function navPages(nodes: Node[]): Item[] {
	return nodes.flatMap((node) => {
		if (node.type === "page") {
			return [node];
		}
		if (node.type === "folder") {
			return navPages(node.children);
		}
		return [];
	});
}

const nav = navPages(source.pageTree.children);
const navUrls = nav.map((page) => page.url);

describe("docs sidebar", () => {
	test("every meta.json entry has a page, so no sidebar entry goes missing", () => {
		expect(listedPages.filter((page) => !pageSlugs.includes(page))).toEqual([]);
		expect(nav).toHaveLength(listedPages.length);
	});

	test("meta.json lists every page exactly once, and pulls in nothing unlisted", () => {
		expect([...listedPages].sort()).toEqual([...pageSlugs].sort());
		expect(meta.pages).not.toContain("...");
	});

	test("lists the Seasons and Records player pages", () => {
		expect(nav.find((page) => page.url === "/docs/seasons")?.name).toBe(
			"Seasons"
		);
		expect(nav.find((page) => page.url === "/docs/stats")?.name).toBe(
			"Records"
		);
	});

	test("has no developer section and none of the pages moved to docs/internal", () => {
		const moved = [
			"deployment",
			"host-a-server",
			"loadouts",
			"match-records",
			"nav-and-population",
			"plugin-tests",
			"portal-and-auth",
			"telemetry-and-sync",
			"trading",
			"workshop-maps",
			"workshop-stamps",
			"writing-docs",
			"xpromo",
		];
		expect(moved.filter((slug) => navUrls.includes(`/docs/${slug}`))).toEqual(
			[]
		);
		expect(meta.pages.filter((entry) => SEPARATOR.test(entry))).toEqual([
			"---In the field---",
			"---Contracts and levels---",
			"---Items and people---",
			"---API reference---",
		]);
	});

	test("the API reference comes last, and only with a document that has routes", () => {
		expect(meta.pages.slice(-2)).toEqual([
			"---API reference---",
			API_REFERENCE,
		]);
		const file = readAppFile("openapi/renown-public.generated.json");
		const spec = JSON.parse(file) as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths).length).toBeGreaterThan(0);
	});
});
