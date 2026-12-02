import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

import { loader } from "fumadocs-core/source";
import type { Item, Node } from "fumadocs-core/page-tree";

// Builds the sidebar the way the docs site does, from the real files in
// content/docs, so a page missing from meta.json or a renamed file shows up.

const CONTENT_DIR = new URL("../content/docs/", import.meta.url);

function readDoc(name: string): string {
	return readFileSync(new URL(name, CONTENT_DIR), "utf8");
}

function frontmatterTitle(source: string): string | undefined {
	const block = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	return block?.[1]?.match(/^title:\s*(.+)$/m)?.[1]?.trim();
}

const docFiles = readdirSync(CONTENT_DIR).filter((name) => name.endsWith(".mdx"));
const meta = JSON.parse(readDoc("meta.json")) as { pages: string[]; title: string };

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
		const pageNames = new Set(docFiles.map((name) => name.replace(/\.mdx$/, "")));
		expect(meta.pages.filter((page) => !pageNames.has(page))).toEqual([]);
		expect(nav).toHaveLength(meta.pages.length);
	});
});

describe("Host a server page", () => {
	const page = readDoc("host-a-server.mdx");

	test("has no live Alchemy link while hosting is not launched", () => {
		expect(page).toContain("Alchemy hosting (coming soon)");
		expect(page).not.toMatch(/\]\(https?:\/\/[^)]*alchemy/i);
		expect(page).not.toMatch(/href="https?:\/\/[^"]*alchemy/i);
	});

	test("offers no prices, trials or free plans", () => {
		expect(page).not.toMatch(/[$€£]\s?\d|\bper month\b|\btrial\b|\bfree\b/i);
	});

	test("links to the self-hosting Deployment page", () => {
		expect(page).toContain("](./deployment)");
	});
});
