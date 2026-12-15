import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
	collectPageDates,
	hasFullHistory,
	MANIFEST_FILE,
	readManifest,
	settleDates,
	staleEntries,
} from "../src/lib/content-history";

// Writes or checks content-timestamps.json, the page dates the Docker build
// reads in place of the Git history (see src/lib/content-history.ts).
//   bun scripts/content-timestamps.ts            write it from the Git history
//   bun scripts/content-timestamps.ts --staged   same, for the commit being made (the hook)
//   bun scripts/content-timestamps.ts --check    fail when it is out of date

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = new Set(process.argv.slice(2));

if (!(await hasFullHistory(appDir))) {
	process.stdout.write(
		`${MANIFEST_FILE}: skipped, this clone has no full Git history\n`
	);
	process.exit(0);
}

if (args.has("--check")) {
	const stale = staleEntries(
		await collectPageDates(appDir),
		readManifest(appDir)
	);
	if (stale.length > 0) {
		process.stderr.write(
			`${MANIFEST_FILE} is out of date for:\n${stale.map((key) => `  ${key}`).join("\n")}\nRun: bun run --cwd apps/fumadocs timestamps, then commit the file.\n`
		);
		process.exit(1);
	}
	process.stdout.write(`${MANIFEST_FILE}: current\n`);
} else {
	const dates = settleDates(
		await collectPageDates(appDir, args.has("--staged")),
		readManifest(appDir)
	);
	writeFileSync(
		path.join(appDir, MANIFEST_FILE),
		`${JSON.stringify(dates, null, 2)}\n`
	);
	process.stdout.write(
		`${MANIFEST_FILE}: ${Object.keys(dates).length} pages\n`
	);
}
