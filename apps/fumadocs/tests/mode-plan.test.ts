/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The pictures of how each playlist plays are drawn by the same component on
 * renown.tf and in the manual. The docs image does not install the site's
 * packages, so the manual keeps its own copy of the three files; these tests
 * hold the copies together and fail the moment they differ.
 */

const DOCS = join(import.meta.dir, "../src");
const WEB = join(import.meta.dir, "../../web/src");

const COPIES: readonly (readonly [string, string])[] = [
	["components/mode-plan.tsx", "components/portal/mode-plan.tsx"],
	["components/mode-plans.ts", "components/portal/mode-plans.ts"],
	["styles/mode-plan.css", "styles/mode-plan.css"],
];

describe("the mode pictures in the manual", () => {
	for (const [docs, web] of COPIES) {
		test(`${docs} is the site's own`, () => {
			expect(readFileSync(join(DOCS, docs), "utf8")).toBe(
				readFileSync(join(WEB, web), "utf8")
			);
		});
	}
});
