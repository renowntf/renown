import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COSMETIC_CATALOG } from "@renown/game-data";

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

// The Loadout shows each worn item by its catalog icon (items-<class>.json,
// tools/tf-items.ts), so every icon a catalog names has to be served: one
// left out of the store shows an empty tile.
const TF_ASSETS = "apps/web/public/assets/renown/tf";
const CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
];

describe("every catalog item has its icon", () => {
	test("each icon a class catalog names is a manifest file", () => {
		const listed = new Set(manifestPaths);
		const missing: string[] = [];
		for (const classId of CLASSES) {
			const catalog = JSON.parse(
				readFileSync(join(ROOT, TF_ASSETS, `items-${classId}.json`), "utf8")
			) as { items: Record<string, { i?: string }> };
			for (const [defindex, entry] of Object.entries(catalog.items)) {
				const path = `${TF_ASSETS}/icons/${entry.i}.webp`;
				if (entry.i && !listed.has(path)) {
					missing.push(`${classId} ${defindex}: ${path}`);
				}
			}
		}
		expect(missing).toEqual([]);
	});
});

// Renown's own cosmetics (game-data cosmetics.ts) name their picture by its
// URL. Each one has to be a file the site serves: tracked in git under
// public/, or a TF2 file the manifest puts in place. One that is neither
// shows a broken tile on Items, the Mann Co. Catalog and the Loadout.
describe("every cosmetic picture is served", () => {
	test("each image a cosmetic names is a tracked or manifest file", () => {
		const listed = new Set(manifestPaths);
		const tracked = new Set(git(["ls-files", "apps/web/public"]));
		const missing = COSMETIC_CATALOG.flatMap((item) => {
			if (!item.image) {
				return [];
			}
			const path = `apps/web/public${item.image.split("?")[0]}`;
			return listed.has(path) || tracked.has(path)
				? []
				: [`${item.id}: ${path}`];
		});
		expect(
			COSMETIC_CATALOG.filter((item) => item.image).length
		).toBeGreaterThan(50);
		expect(missing).toEqual([]);
	});
});
