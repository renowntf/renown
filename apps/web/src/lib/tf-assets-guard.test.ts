import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Valve's models, sounds, fonts and art stay out of git: the repo is public
// under the AGPL, and these files are not ours to license. They are listed in
// tools/tf-assets/manifest.txt and put in place by tools/tf-assets/fetch.sh.
const ROOT = join(import.meta.dir, "../../../..");
const TOOLS = join(ROOT, "tools/tf-assets");
const LINE_BREAK = /\r?\n/;
const MANIFEST_LINE = /^[0-9a-f]{64} {2}(\S.*)$/;

const rules = readFileSync(join(TOOLS, "rules.txt"), "utf8")
	.split(LINE_BREAK)
	.filter(Boolean)
	.map((line) => new RegExp(line));
const isTf2File = (path: string) => rules.some((rule) => rule.test(path));

const manifestLines = readFileSync(join(TOOLS, "manifest.txt"), "utf8")
	.split(LINE_BREAK)
	.filter(Boolean);
const manifestPaths = manifestLines.map(
	(line) => MANIFEST_LINE.exec(line)?.[1] ?? `bad line: ${line}`
);

function git(args: readonly string[], input?: string): string[] {
	const run = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", input });
	if (run.error) {
		throw run.error;
	}
	return run.stdout.split(LINE_BREAK).filter(Boolean);
}

describe("TF2 files stay out of git", () => {
	test("no tracked file is a TF2 file", () => {
		const tracked = git(["ls-files"]);
		expect(tracked.length).toBeGreaterThan(1000);
		expect(tracked.filter(isTf2File)).toEqual([]);
	});

	test("every manifest line is a SHA-256 and a TF2 path, once, in order", () => {
		expect(manifestPaths.length).toBeGreaterThan(1000);
		expect(manifestPaths.filter((path) => !isTf2File(path))).toEqual([]);
		expect(new Set(manifestPaths).size).toBe(manifestPaths.length);
		expect(manifestPaths).toEqual([...manifestPaths].sort());
	});

	test("git ignores every file fetch.sh puts in place", () => {
		const ignored = new Set(
			git(["check-ignore", "--no-index", "--stdin"], manifestPaths.join("\n"))
		);
		expect(manifestPaths.filter((path) => !ignored.has(path))).toEqual([]);
	});
});
