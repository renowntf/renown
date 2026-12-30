import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Glob } from "bun";

// A page that says `siteCard: false` promises a share picture of its own. With
// no opengraph-image file beside it, its link has no picture at all, as a
// watch link (/live/<server>) had.

test("every page without the site's share picture has its own", () => {
	const pages = [...new Glob("**/*.{ts,tsx}").scanSync(import.meta.dir)].filter(
		(file) =>
			!file.includes(".test.") &&
			readFileSync(join(import.meta.dir, file), "utf8").includes(
				"siteCard: false"
			)
	);
	expect(pages.length).toBeGreaterThan(10);
	const bare = pages.filter(
		(file) =>
			!existsSync(join(import.meta.dir, dirname(file), "opengraph-image.tsx"))
	);
	expect(bare).toEqual([]);
});
