import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";

import { AOT_REDIRECTS, AOT_SITE_URL } from "./aot-addresses";

const SRC = join(import.meta.dir, "..");
const NEXT_CONFIG = join(import.meta.dir, "..", "..", "next.config.ts");
const SOURCE_FILE = /\.(tsx?|css|json|mdx?)$/;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) {
			return sourceFiles(path);
		}
		return SOURCE_FILE.test(name) && !name.includes(".test.") ? [path] : [];
	});
}

function redirectOf(address: string) {
	return AOT_REDIRECTS.find((rule) =>
		getPathMatch(rule.source, { removeUnnamedParams: true, strict: true })(
			address
		)
	);
}

describe("Attack on Teufort lives on aot.titan.tf", () => {
	test("renown.tf has no copy of the AOT page", () => {
		// Source files, not folders: a build can leave an empty folder behind.
		for (const dir of [
			join(SRC, "app", "attack-on-teufort"),
			join(SRC, "components", "aot-site"),
			join(SRC, "styles", "aot-site"),
		]) {
			expect(existsSync(dir) ? sourceFiles(dir) : []).toEqual([]);
		}
		expect(existsSync(join(SRC, "styles", "aot-site.css"))).toBe(false);
	});

	test("the old address and anything under it go to aot.titan.tf for good", () => {
		// Next takes a trailing slash off first, with a 308 of its own.
		for (const address of ["/attack-on-teufort", "/attack-on-teufort/tour"]) {
			const rule = redirectOf(address);
			expect(rule?.destination).toBe(`${AOT_SITE_URL}/`);
			expect(rule?.permanent).toBe(true);
		}
		expect(redirectOf("/attack")).toBeUndefined();
	});

	test("next.config.ts serves the rules", () => {
		const config = readFileSync(NEXT_CONFIG, "utf8");
		expect(config).toContain("...AOT_REDIRECTS");
	});

	test("the sitemap and the site's own links leave the old address out", () => {
		const linking = sourceFiles(SRC).filter(
			(path) =>
				!path.endsWith("aot-addresses.ts") &&
				readFileSync(path, "utf8").includes("/attack-on-teufort")
		);
		expect(linking).toEqual([]);
	});
});
