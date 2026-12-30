/// <reference types="bun" />
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "../src", path), "utf8");

// The router scrolls to the top of a new page only when it can measure where
// that page starts (components/page-top.tsx).
test("every docs page starts with a top the router can measure", () => {
	const page = read("app/docs/[[...slug]]/page.tsx");
	const pages = page.match(/<DocsPage\b/g) ?? [];
	expect(pages.length).toBeGreaterThan(0);
	expect(page.match(/<PageTop \/>\s*<DocsPage\b/g)).toHaveLength(pages.length);
});

test("that top has a size and does not stick to the window", () => {
	const rule = read("styles/page.css").match(/\.rn-page-top \{([^}]*)\}/)?.[1];
	expect(rule).toMatch(/height:\s*1px/);
	expect(rule).not.toMatch(/position|display/);
});
