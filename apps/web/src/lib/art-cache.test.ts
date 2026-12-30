import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { ART_EDGE_RULE } from "./art-cache";

describe("the art's time at the edge", () => {
	const match = getPathMatch(ART_EDGE_RULE.source);

	test("covers the art in every folder", () => {
		for (const path of [
			"/assets/tf2/mvm-credits.webp",
			"/assets/maps/stills/mvm_underworld_rc3.webp",
			"/assets/renown/bosses/goal/giant-heavy-hat.webp",
		]) {
			expect(match(path)).not.toBe(false);
		}
	});

	test("covers no page, no worker and not the fonts", () => {
		for (const path of [
			"/",
			"/play",
			"/sw.js",
			"/version.json",
			"/assets/tf2/tf2-build.woff2",
			"/assets/tf2/tf2-build-latin.woff2",
			"/assets/tf2/tf2-secondary.woff2",
		]) {
			expect(match(path)).toBe(false);
		}
	});

	test("says nothing to browsers: they still ask on every visit", () => {
		expect(ART_EDGE_RULE.headers.map((header) => header.key)).toEqual([
			"Cloudflare-CDN-Cache-Control",
		]);
	});

	test("next.config.ts sends the rule from headers()", () => {
		const text = readFileSync(
			join(import.meta.dir, "../../next.config.ts"),
			"utf8"
		);
		expect(text).toMatch(
			/async headers\(\)\s*\{\s*return \[[^\]]*\bART_EDGE_RULE\b/
		);
	});
});
