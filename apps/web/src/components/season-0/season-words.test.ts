import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

// Seasons roll on by themselves. A page that prints the name of the season
// Renown ships with keeps saying "Season 1" after it ended, as the update page
// did. The season of the day comes from the snapshot or lib/season-name.ts.

const SOURCE = join(import.meta.dir, "..", "..");
const SHIPPED_NAME = /DEFAULT_SEASON_PARTS|DEFAULT_SEASON\.label/;

test("no page prints the name of the season the site ships with", () => {
	const files = [...new Glob("**/*.{ts,tsx}").scanSync(SOURCE)].filter(
		(file) => !file.includes(".test.")
	);
	expect(files.length).toBeGreaterThan(100);
	expect(
		files.filter((file) =>
			SHIPPED_NAME.test(readFileSync(join(SOURCE, file), "utf8"))
		)
	).toEqual([]);
});
