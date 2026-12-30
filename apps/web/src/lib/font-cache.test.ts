import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { FONT_CACHE_RULE } from "./font-cache";

const ROOT = join(import.meta.dir, "..");

/** A font's first file and the letters it is used for (fonts.css). */
const FACE =
	/@font-face \{[^}]*?url\("([^"]+\.woff2)"\)[^}]*?unicode-range:([^;}]+);/g;

describe("the TF2 fonts' cache time", () => {
	const match = getPathMatch(FONT_CACHE_RULE.source);

	test("covers every TF2 font the layout asks for ahead", () => {
		const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
		const fonts = layout.match(/\/assets\/tf2\/[\w-]+\.woff2/g) ?? [];
		expect(fonts.length).toBeGreaterThan(0);
		for (const font of fonts) {
			expect(match(font)).not.toBe(false);
		}
	});

	test("covers every font file the styles name", () => {
		const styles = readFileSync(join(ROOT, "styles/base/fonts.css"), "utf8");
		const fonts = styles.match(/\/assets\/tf2\/[\w-]+\.woff2/g) ?? [];
		expect(fonts).toHaveLength(4);
		for (const font of fonts) {
			expect(match(font)).not.toBe(false);
		}
	});

	// A letter in both ranges, or a space in the whole file's, would bring the
	// whole file to every page again (renowntf/renown#322).
	test("a page of plain words needs only the files asked for ahead", () => {
		const styles = readFileSync(join(ROOT, "styles/base/fonts.css"), "utf8");
		const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
		const plain = [...styles.matchAll(FACE)]
			.filter(([, , range]) => range?.includes("U+20-7E"))
			.map(([, file]) => file ?? "");
		expect(plain).toHaveLength(2);
		for (const file of plain) {
			expect(layout).toContain(`href="${file}"`);
		}
	});

	test("covers nothing else", () => {
		for (const path of ["/", "/assets/tf2/logo.png", "/sw.js"]) {
			expect(match(path)).toBe(false);
		}
	});

	test("next.config.ts sends the rule from headers()", () => {
		const text = readFileSync(join(ROOT, "../next.config.ts"), "utf8");
		expect(text).toMatch(
			/async headers\(\)\s*\{\s*return \[[^\]]*\bFONT_CACHE_RULE\b/
		);
	});
});
