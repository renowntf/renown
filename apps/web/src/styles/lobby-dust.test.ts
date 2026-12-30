import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The lobby's dust drifts for as long as the page is open. It once slid by
// its background-position, so the browser painted the whole screen anew every
// frame, and a tap on the menu button waited for it (renowntf/renown#322).

const COMMENT = /\/\*[\s\S]*?\*\//g;
const IMPORT = /^import "\.\.\/\.\.\/styles\/(lobby[a-z-]*\.css)";$/gm;
const DUST_FRAMES = /@keyframes lb-dust \{([\s\S]*?)\n\}/;
const PROPERTY = /^\s*([a-z-]+):/gm;
const SPECK = /<i \/>/g;
const SPECK_PLACE = /\.lb__dust i:nth-child\((\d+)\)/g;

/** What a browser can animate without painting. */
const FREE = new Set(["opacity", "rotate", "scale", "transform", "translate"]);

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), "utf8");
const view = read("../components/lobby/lobby-view.tsx");
const sheets = [...view.matchAll(IMPORT)]
	.map((found) => read(found[1] ?? "").replace(COMMENT, ""))
	.join("\n");

describe("the lobby's dust", () => {
	test("only moves and fades, so no frame paints the screen again", () => {
		const frames = sheets.match(DUST_FRAMES)?.[1] ?? "";
		const animated = [...frames.matchAll(PROPERTY)].map((hit) => hit[1] ?? "");
		expect(animated).toContain("translate");
		expect(animated.filter((name) => !FREE.has(name))).toEqual([]);
	});

	test("every speck the lobby draws has its place", () => {
		const dust = view.split('className="lb__dust">')[1]?.split("</div>")[0];
		const drawn = dust?.match(SPECK)?.length ?? 0;
		const placed = [...sheets.matchAll(SPECK_PLACE)].map((hit) =>
			Number(hit[1])
		);
		expect(drawn).toBeGreaterThan(0);
		expect(placed).toEqual(Array.from({ length: drawn }, (_, at) => at + 1));
	});
});
