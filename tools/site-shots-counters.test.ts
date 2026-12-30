import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isCounter, NO_COUNTERS } from "./site-shots-counters.mjs";

const read = (path: string) =>
	readFileSync(join(import.meta.dir, "..", path), "utf8");

const LAYOUTS = [
	"apps/web/src/app/layout.tsx",
	"apps/fumadocs/src/app/layout.tsx",
];
/** Where a browser gets its flags for the live site. */
const BROWSERS = [
	"tools/push-check-chrome.ts",
	"tools/signed-in/phone.ts",
	"tools/signed-in/stack.ts",
	"tools/site-shots.mjs",
];

describe("our own checks are no visitors", () => {
	test("the counter in each layout is one the checks leave out", () => {
		for (const layout of LAYOUTS) {
			const [, script = ""] =
				/src="(https:\/\/[^"]+\.js)"/.exec(read(layout)) ?? [];
			expect(isCounter(script)).toBe(true);
			expect(NO_COUNTERS).toContain(`MAP ${new URL(script).host} ~NOTFOUND`);
		}
	});

	test("the site's own addresses are not counters", () => {
		expect(isCounter("https://renown.tf/account")).toBe(false);
		expect(isCounter("https://api.renown.tf/")).toBe(false);
	});

	test("each browser has the rules in its one resolver flag", () => {
		for (const browser of BROWSERS) {
			const flags = read(browser).match(/--host-resolver-rules=.*/g) ?? [];
			expect(flags).toHaveLength(1);
			expect(flags[0]).toContain(`\${NO_COUNTERS}`);
		}
	});

	test("the push check's small checkout has the rules", () => {
		expect(read(".github/workflows/push-check.yml")).toContain(
			"/tools/site-shots-counters.mjs\n"
		);
	});
});
