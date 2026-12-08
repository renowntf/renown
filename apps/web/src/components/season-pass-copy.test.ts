import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// The pass is as long as the live season config says (S-13): no page, doc,
// email, bot reply, plugin line or poster may give it a fixed length, the
// old 50 or today's 100. This reads the sources of the pass, the site, the
// docs, the emails, the bot and the plugin and fails on any line that does.

const ROOT = join(import.meta.dir, "../../../..");

/** Where pass, site, docs and email words live. */
const SOURCES = [
	// The site, with its llms.txt route and posters.
	"apps/web/src",
	"apps/fumadocs/content",
	"apps/fumadocs/src",
	"docs/internal",
	"packages/emails/src",
	"packages/game-data/src",
	"apps/server/src",
	"apps/discord/src",
	"game/tf/addons/sourcemod/scripting/renown",
	"game/tf/addons/sourcemod/translations",
	"tools/dev-mock-season-pass.ts",
];

const TEXT_FILE = /\.(css|inc|md|mdx|sp|ts|tsx|txt)$/;
const OLD_LENGTH =
	/\b(50|100) (pass )?levels\b|\bof (50|100) levels\b|\bpass level \d+ of (50|100)\b|\b(fifty|hundred) levels\b|\bof 50\b/i;
const THIS_FILE = relative(ROOT, import.meta.path).replaceAll("\\", "/");

function filesUnder(path: string): string[] {
	let stat: ReturnType<typeof statSync>;
	try {
		stat = statSync(path);
	} catch {
		return [];
	}
	if (stat.isFile()) {
		return TEXT_FILE.test(path) ? [path] : [];
	}
	return readdirSync(path)
		.filter((name) => name !== "node_modules")
		.flatMap((name) => filesUnder(join(path, name)));
}

describe("the old pass length", () => {
	test("reads its sources at all", () => {
		expect(
			SOURCES.flatMap((source) => filesUnder(join(ROOT, source))).length
		).toBeGreaterThan(500);
	});

	test('no source says "50 levels", "100 levels", "of 50" or "fifty levels"', () => {
		const found: string[] = [];
		for (const source of SOURCES) {
			for (const file of filesUnder(join(ROOT, source))) {
				const name = relative(ROOT, file).replaceAll("\\", "/");
				if (name === THIS_FILE) {
					continue;
				}
				readFileSync(file, "utf8")
					.split("\n")
					.forEach((line, index) => {
						if (OLD_LENGTH.test(line)) {
							found.push(`${name}:${index + 1}: ${line.trim()}`);
						}
					});
			}
		}
		expect(found).toEqual([]);
	});
});
