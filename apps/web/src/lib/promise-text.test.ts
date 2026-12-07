import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The audit of 7 Dec 2026: nothing on the site promises what is not there.
// Each text below was removed; this test fails if one comes back anywhere in
// the web source (tests aside).

const ROOT = join(import.meta.dir, "..");
const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.tsx?$/;

const REMOVED: readonly { item: string; text: RegExp }[] = [
	{ item: "R-09", text: /servers are not open yet/i },
	{ item: "R-09", text: /servers open later/i },
	{ item: "R-09", text: /servers are not up yet/i },
	{ item: "R-09", text: /before day one/i },
	{ item: "R-09", text: /Play the day the servers open/ },
];

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return sourceFiles(path);
		}
		return SOURCE.test(name) && !TEST.test(name) ? [path] : [];
	});
}

const FILES = sourceFiles(ROOT).map((path) => ({
	path: path.slice(ROOT.length + 1),
	text: readFileSync(path, "utf8"),
}));

describe("removed promise texts stay removed", () => {
	for (const { item, text } of REMOVED) {
		test(`${item}: ${text.source}`, () => {
			expect(
				FILES.filter((file) => text.test(file.text)).map((file) => file.path)
			).toEqual([]);
		});
	}
});
