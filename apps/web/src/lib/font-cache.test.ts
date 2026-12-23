import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { FONT_CACHE_RULE } from "./font-cache";

const ROOT = join(import.meta.dir, "..");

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
