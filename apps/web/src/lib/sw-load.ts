// Runs the service worker's plain-script files (public/sw/) for the tests the
// way a worker runs them after importScripts: one shared scope, with the
// worker's globals (self, caches, fetch) passed in.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SW = fileURLToPath(new URL("../../public/sw", import.meta.url));

/**
 * Loads `files` in order into one scope and answers the values of `names`.
 * @param globals what the scripts see as globals (self, caches, fetch)
 */
export function loadWorker<T extends Record<string, unknown>>(
	files: readonly string[],
	globals: Record<string, unknown>,
	names: readonly (keyof T & string)[]
): T {
	const source = files
		.map((file) => readFileSync(path.join(SW, file), "utf8"))
		.join("\n");
	const keys = Object.keys(globals);
	const run = new Function(
		...keys,
		`${source}\nreturn { ${names.join(", ")} };`
	);
	return run(...keys.map((key) => globals[key])) as T;
}
