import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import robots from "./robots";

// R-32: /dashboard was an account page nothing linked to, and a signed-in
// visitor was always sent to /login (the web server cannot read the API's
// session cookie). Its only content was the Renown Pass checkout, which is not
// on sale, so the route is gone rather than mended. Nothing may point to it.
const SRC = join(import.meta.dir, "..");
const SOURCE_FILE = /\.(tsx?|css|json)$/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return sourceFiles(path);
		}
		return SOURCE_FILE.test(name) && !name.endsWith(".test.ts") ? [path] : [];
	});
}

describe("removed routes", () => {
	test("/dashboard has no page", () => {
		expect(existsSync(join(import.meta.dir, "dashboard"))).toBe(false);
	});

	test("no web source links to /dashboard", () => {
		const linking = sourceFiles(SRC).filter((path) =>
			readFileSync(path, "utf8").includes("/dashboard")
		);
		expect(linking).toEqual([]);
	});

	// /ai was the starter template's chat page (noindex, never linked); its
	// page went on 2 Dec (f68abd0b) and left a layout with no page behind.
	test("/ai leaves no page or layout behind", () => {
		expect(existsSync(join(import.meta.dir, "ai"))).toBe(false);
	});

	test("robots.txt no longer names /dashboard", () => {
		const rules = [robots().rules].flat();
		const disallowed = rules.flatMap((rule) => [rule.disallow ?? []].flat());
		expect(disallowed).not.toContain("/dashboard");
		expect(disallowed).toContain("/admin");
	});
});
