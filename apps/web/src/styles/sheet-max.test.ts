import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The owner's rule (12 and 13 Dec 2026): on a phone every dialog, sheet,
// popover and menu opens in the one bottom drawer (@renown/ui Credenza and
// DropDrawer), at most half the screen tall, and what does not fit scrolls
// inside it. Since #1225 a drawer with more to show can be pulled up to
// nearly the whole screen. Each limit is one token (base/tokens.css) that the
// drawer uses; no sheet may bring back a phone sheet of its own.

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");
const UI = "../../../../packages/ui/src/components";
const COMMENT = /\/\*[\s\S]*?\*\//g;
const TOKEN = /--rn-sheet-max:\s*50dvh;/;
const DRAWER = /\.rn-drawer\.rn-drawer\.rn-drawer\s*\{([^}]*)\}/;
const TALL_TOKEN = /--rn-sheet-full:\s*calc\(94dvh - /;
const TALL =
	/\.rn-drawer\[data-level="full"\]\s*\{\s*--rn-sheet-max:\s*var\(--rn-sheet-full\);/;
const MAX = /max-height:\s*min\(\s*var\(--rn-sheet-max\),/;
const HIDES = /overflow:\s*hidden/;
const FRAME_MAX = /max-h-\[var\(--rn-sheet-max,50dvh\)\]/;
const FRAME_BODY = /min-h-0 overflow-y-auto overscroll-contain/;
const PHONE = /@media \(max-width: 760px\)/g;
const FIXED = /position:\s*fixed/;
const RULE = /([^{}]+)\{([^{}]*)\}/g;

/** Every stylesheet of the site, by its path under styles. */
function sheets(dir = ""): string[] {
	return readdirSync(join(import.meta.dir, dir), { withFileTypes: true })
		.flatMap((entry) => {
			const path = dir ? `${dir}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				return sheets(path);
			}
			return path.endsWith(".css") ? [path] : [];
		})
		.sort();
}

/** The text of each phone query in a sheet, braces matched. */
function phoneBlocks(css: string): string[] {
	const blocks: string[] = [];
	for (const match of css.matchAll(PHONE)) {
		const start = css.indexOf("{", match.index);
		let depth = 1;
		let end = start + 1;
		while (depth > 0 && end < css.length) {
			if (css[end] === "{") {
				depth += 1;
			} else if (css[end] === "}") {
				depth -= 1;
			}
			end += 1;
		}
		blocks.push(css.slice(start + 1, end - 1));
	}
	return blocks;
}

/** The selectors a sheet pins to the phone's screen by itself. */
function pinnedOnPhone(file: string): string[] {
	const css = read(file).replace(COMMENT, "");
	return phoneBlocks(css).flatMap((block) =>
		[...block.matchAll(RULE)]
			.filter((rule) => FIXED.test(rule[2] ?? ""))
			.map((rule) => `${file}: ${(rule[1] ?? "").trim()}`)
	);
}

describe("the bottom drawer on a phone", () => {
	test("the limit is half the screen", () => {
		expect(read("base/tokens.css")).toMatch(TOKEN);
	});

	test("pulled up it is nearly the whole screen", () => {
		expect(read("base/tokens.css")).toMatch(TALL_TOKEN);
		expect(read("base/drawer.css")).toMatch(TALL);
	});

	test("every drawer keeps to it, whatever its surface says", () => {
		const css = read("base/drawer.css").replace(COMMENT, "");
		const rule = css.match(DRAWER)?.[1] ?? "";
		expect(rule).toMatch(MAX);
		expect(rule).toMatch(HIDES);
	});

	test("the drawer's body is what scrolls", () => {
		const frame = read(`${UI}/drawer-frame.tsx`);
		expect(frame).toMatch(FRAME_MAX);
		expect(frame).toMatch(FRAME_BODY);
	});

	// The tab bar along the bottom of a phone is part of the page, not a sheet,
	// and so is the small mark of a pull at its top.
	test("no sheet pins a phone sheet of its own to the screen", () => {
		expect(sheets().flatMap(pinnedOnPhone)).toEqual([
			"base/touch.css: .rn-pull",
			"phone.css: .rn-dock",
		]);
	});
});
