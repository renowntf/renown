import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// One currency (#178): Australium bars are the only currency a merc reads
// about, on the site, in the docs and in game. The old second currency
// stays only where nobody reads it: identifiers, cookie and API keys that
// an older game server still sends, the conversion's own code, internal
// notes, and the 3D model kept in currency-3d (shown nowhere).

const ROOT = join(import.meta.dir, "../../..");
const SCRIPTING = join(ROOT, "game/tf/addons/sourcemod/scripting");
const WORD = /shard/i;

function filesUnder(dir: string, extensions: readonly string[]): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter(
			(entry) =>
				entry.isFile() &&
				extensions.some((extension) => entry.name.endsWith(extension))
		)
		.map((entry) => join(entry.parentPath, entry.name));
}

/** Lines of the files under dir that name the old currency. */
function mentions(
	dir: string,
	extensions: readonly string[],
	skip: (path: string) => boolean = () => false
): string[] {
	return filesUnder(dir, extensions)
		.filter((path) => !skip(path))
		.flatMap((path) =>
			readFileSync(path, "utf8")
				.split("\n")
				.map((line, index) => ({ index, line }))
				.filter(({ line }) => WORD.test(line))
				.map(({ index }) => `${relative(ROOT, path)}:${index + 1}`)
		);
}

/** A string a program reads (a key, a cookie or a query), not a person. */
function isKey(text: string): boolean {
	return /^[a-z][A-Za-z_]*$/.test(text) || /^[^ ]*&shards=%d$/.test(text);
}

/** The string literals of source that name the old currency as text. */
function shownStrings(source: string): string[] {
	return [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)]
		.map((match) => match[1] ?? "")
		.filter((text) => WORD.test(text) && !isKey(text));
}

describe("one currency: no other currency in what a merc reads", () => {
	test("the player docs", () => {
		expect(
			mentions(join(ROOT, "apps/fumadocs/content"), [".md", ".mdx"])
		).toEqual([]);
	});

	test("the website, but for the kept 3D model", () => {
		const kept = join(ROOT, "apps/web/src/components/currency-3d");
		expect(
			mentions(
				join(ROOT, "apps/web/src"),
				[".ts", ".tsx", ".css", ".json"],
				(path) => path.startsWith(kept)
			)
		).toEqual([]);
		expect(existsSync(join(kept, "shard-model.ts"))).toBe(true);
		expect(existsSync(join(kept, "shard-stage.ts"))).toBe(true);
	});

	test("the game server's chat lines, menus and help", () => {
		const shown = filesUnder(SCRIPTING, [".sp", ".inc"])
			// Plugin tests may name the old command to check it is gone.
			.filter(
				(path) => !(path.includes("third_party") || path.endsWith("tests.inc"))
			)
			.flatMap((path) =>
				shownStrings(readFileSync(path, "utf8")).map(
					(text) => `${relative(ROOT, path)}: ${text}`
				)
			);
		expect(shown).toEqual([]);
	});

	test("the texts this package gives the site and the game", () => {
		const shown = filesUnder(join(import.meta.dir, "../src"), [".ts"]).flatMap(
			(path) =>
				shownStrings(readFileSync(path, "utf8")).map(
					(text) => `${relative(ROOT, path)}: ${text}`
				)
		);
		expect(shown).toEqual([]);
	});
});
