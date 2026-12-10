import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { BADGES, BRAND_KIT_ZIP, LOCKUPS, MARKS } from "./brand-facts";

// The /brand page links every logo's SVG and PNG. The PNGs once matched the
// repo's ignore rule for proof captures (renown-*.png), so they never shipped
// and every PNG download on renown.tf/brand answered 404.
const PUBLIC = join(import.meta.dir, "../../../public");
const LINE_BREAK = /\r?\n/;

const linked = [
	BRAND_KIT_ZIP,
	...[...MARKS, ...BADGES, ...LOCKUPS].flatMap((logo) => [
		`/brand/${logo.file}.svg`,
		`/brand/${logo.file}-${logo.png}.png`,
	]),
];

/** The paths git ignores, of the ones asked: one git call for all. */
function ignoredByGit(paths: readonly string[]): string[] {
	const run = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
		cwd: PUBLIC,
		input: paths.join("\n"),
	});
	return String(run.stdout)
		.split(LINE_BREAK)
		.filter((line) => line.length > 0);
}

describe("brand kit files", () => {
	test("every file the page links is in public/brand", () => {
		for (const href of linked) {
			expect(existsSync(join(PUBLIC, href))).toBe(true);
		}
	});

	test("no linked file is ignored by git, so each one ships", () => {
		expect(ignoredByGit(linked.map((href) => href.slice(1)))).toEqual([]);
	});
});
