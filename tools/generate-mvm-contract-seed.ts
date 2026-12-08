// Writes the plugin's two first-boot contract files from game-data
// (packages/game-data/src/contract-seed.ts). The game-data test
// contract-seed.test.ts fails while a file on disk differs.

import { writeFileSync } from "node:fs";
import { contractSeedFiles } from "../packages/game-data/src/index";

/** A contract's id line in a seed file. */
const ID_LINE = /^ {4}"/;

for (const [path, text] of contractSeedFiles()) {
	writeFileSync(path, text, "utf8");
	const rows = text.split("\n").filter((line) => ID_LINE.test(line)).length;
	console.log(`Wrote ${rows} contracts to ${path}`);
}
