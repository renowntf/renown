import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { FRAME_HEADERS, FRAME_HEADERS_RULE } from "./frame-headers";

const NEXT_CONFIG = join(import.meta.dir, "..", "..", "next.config.ts");

describe("frame protection", () => {
	test("forbids other sites from framing a page", () => {
		const byKey = Object.fromEntries(
			FRAME_HEADERS.map((h) => [h.key, h.value])
		);
		expect(byKey["Content-Security-Policy"]).toBe("frame-ancestors 'self'");
		expect(byKey["X-Frame-Options"]).toBe("SAMEORIGIN");
	});

	test("covers every address, the Discord link page included", () => {
		const match = getPathMatch(FRAME_HEADERS_RULE.source);
		for (const path of ["/", "/account/discord", "/play", "/mann-co/keys"]) {
			expect(match(path)).not.toBe(false);
		}
	});

	test("next.config.ts sends the rule from headers()", () => {
		const text = readFileSync(NEXT_CONFIG, "utf8");
		expect(text).toMatch(
			/async headers\(\)\s*\{\s*return \[\s*FRAME_HEADERS_RULE\b/
		);
		expect(text).toContain('from "./src/lib/frame-headers"');
	});
});
