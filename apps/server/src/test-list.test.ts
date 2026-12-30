import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// `bun run test` names its files one by one, because some of them need a
// process of their own. A test file nobody added to that list never ran: 33
// did not, for weeks, and every check was green.

const LISTED = /src\/[^\s"]+\.test\.ts/g;

test("every server test file is in the test script", () => {
	const { scripts } = JSON.parse(
		readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")
	) as { scripts: { test: string } };
	const listed = new Set(scripts.test.match(LISTED) ?? []);
	const files = readdirSync(import.meta.dir, { recursive: true })
		.map((file) => `src/${String(file).replaceAll("\\", "/")}`)
		.filter((file) => file.endsWith(".test.ts"));
	expect(files.filter((file) => !listed.has(file))).toEqual([]);
	// Bun passes over a name that matches no file, so a renamed one is lost too.
	expect([...listed].filter((file) => !files.includes(file))).toEqual([]);
});
