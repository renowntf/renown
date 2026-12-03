/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import type { Item, Node } from "fumadocs-core/page-tree";
import { loader } from "fumadocs-core/source";

// Builds the sidebar the way the docs site does, from the real files in
// content/docs, so a page missing from meta.json or a renamed file shows up.

const CONTENT_DIR = new URL("../content/docs/", import.meta.url);
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const TITLE_LINE = /^title:\s*(.+)$/m;
const MDX_EXTENSION = /\.mdx$/;
// "---Title---" entries are sidebar separators and "..." pulls in every page not listed
const SEPARATOR = /^---.*---$/;
const ALCHEMY_MD_LINK = /\]\(https?:\/\/[^)]*alchemy/i;
const ALCHEMY_HREF = /href="https?:\/\/[^"]*alchemy/i;
const PRICE_OR_TRIAL = /[$€£]\s?\d|\bper month\b|\btrial\b|\bfree\b/i;

function readDoc(name: string): string {
	return readFileSync(new URL(name, CONTENT_DIR), "utf8");
}

function frontmatterTitle(text: string): string | undefined {
	const block = text.match(FRONTMATTER);
	return block?.[1]?.match(TITLE_LINE)?.[1]?.trim();
}

const docFiles = readdirSync(CONTENT_DIR).filter((name) =>
	name.endsWith(".mdx")
);
const meta = JSON.parse(readDoc("meta.json")) as {
	pages: string[];
	title: string;
};
const pageNames = docFiles.map((name) => name.replace(MDX_EXTENSION, ""));
const listedPages = meta.pages.filter(
	(page) => !SEPARATOR.test(page) && page !== "..."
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

describe("docs sidebar", () => {
	test("lists Host a server, linking to its page", () => {
		const host = nav.find((page) => page.url === "/docs/host-a-server");
		expect(host?.name).toBe("Host a server");
	});

	test("keeps the self-hosting Deployment page, after Host a server", () => {
		const urls = nav.map((page) => page.url);
		expect(urls).toContain("/docs/deployment");
		expect(urls.indexOf("/docs/host-a-server")).toBeLessThan(
			urls.indexOf("/docs/deployment")
		);
	});

	test("every meta.json entry has a page, so no sidebar entry goes missing", () => {
		expect(listedPages.filter((page) => !pageNames.includes(page))).toEqual([]);
		expect(nav).toHaveLength(listedPages.length);
	});

	test("meta.json lists every page exactly once", () => {
		expect([...listedPages].sort()).toEqual([...pageNames].sort());
	});
});

describe("Host a server page", () => {
	const page = readDoc("host-a-server.mdx");

	test("has no live Alchemy link while hosting is not launched", () => {
		expect(page).toContain("Alchemy hosting (coming soon)");
		expect(page).not.toMatch(ALCHEMY_MD_LINK);
		expect(page).not.toMatch(ALCHEMY_HREF);
	});

	test("offers no prices, trials or free plans", () => {
		expect(page).not.toMatch(PRICE_OR_TRIAL);
	});

	test("links to the self-hosting Deployment page", () => {
		expect(page).toContain("](./deployment)");
	});
});
