// Writes our own giant map from its plan, for the compile tools:
//   bun tools/own-maps/make.ts <folder>
// The folder gets <map>.vmf, its mission <map>.pop and numbers.md. When the map
// is too big for TF2, nothing is written and the exit code is 1.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { countMap, overLimits, rowsOf, table } from "./limits";
import { toVmf } from "./vmf";
import { makeMap } from "./world/map";
import { missionText } from "./world/mission";

if (import.meta.main) {
	const [folder] = process.argv.slice(2);
	if (!folder) {
		console.error("usage: bun tools/own-maps/make.ts <folder>");
		process.exit(2);
	}
	const map = makeMap();
	const rows = rowsOf(countMap(map));
	const page = table("Map source", rows);
	console.log(page);
	const wrong = overLimits(rows);
	for (const words of wrong) {
		console.error(`::error::${words}`);
	}
	if (wrong.length > 0) {
		process.exit(1);
	}
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, `${map.name}.vmf`), toVmf(map));
	await writeFile(join(folder, `${map.name}.pop`), missionText());
	await writeFile(join(folder, "numbers.md"), `${page}\n`);
}
