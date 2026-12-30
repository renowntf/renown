import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// use-trades.ts runs on every page. The checks of a trade answer know every
// tradable item, so they stay in a file of their own that only an answer loads.

const SRC = join(import.meta.dir, "..");
const LOADS = /(?:^|\n)(?:im|ex)port (?!type\b)[^;]*?"[^"]*\/trade-answers"/;
const LOADS_GAME_DATA =
	/(?:^|\n)(?:im|ex)port (?!type\b)[^;]*?"@renown\/game-data"/;

test("the checks of a trade answer load only with an answer", () => {
	const loaders = readdirSync(SRC, { encoding: "utf8", recursive: true })
		.filter((path) => /\.tsx?$/.test(path))
		.filter((path) => LOADS.test(readFileSync(join(SRC, path), "utf8")));
	expect(loaders).toEqual([]);
	const hook = readFileSync(join(import.meta.dir, "use-trades.ts"), "utf8");
	expect(LOADS_GAME_DATA.test(hook)).toBe(false);
	expect(hook).toContain('import("./trade-answers")');
});
