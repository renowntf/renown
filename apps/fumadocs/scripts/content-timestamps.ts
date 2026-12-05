import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
	gitDate,
	hasFullHistory,
	MANIFEST_FILE,
	readManifest,
	staleEntries,
} from "../src/lib/content-history";

// Writes or checks content-timestamps.json, the page dates the Docker build
// reads in place of the Git history (see src/lib/content-history.ts).
//   bun scripts/content-timestamps.ts            write it from the Git history
//   bun scripts/content-timestamps.ts --staged   same, staged pages dated now (pre-commit hook)
//   bun scripts/content-timestamps.ts --check    fail when it is out of date

const appDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = new Set(process.argv.slice(2));
const PAGE_FILE = /\.mdx?$/;

const gitPages = (...gitArgs: string[]) =>
	execFileSync("git", gitArgs, { cwd: appDir, encoding: "utf8" })
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => PAGE_FILE.test(line));

async function collect(stagedNow: boolean) {
	const staged = new Set(
		stagedNow
			? gitPages(
					"diff",
					"--cached",
					"--name-only",
					"--relative",
					"--",
					"content/docs"
				)
			: []
	);
	const now = new Date().toISOString();
	const files = gitPages("ls-files", "--", "content/docs").sort();
	const found = await Promise.all(
		files.map((file) => (staged.has(file) ? now : gitDate(appDir, file)))
	);
	const dates: Record<string, string> = {};
	for (const [index, file] of files.entries()) {
		const date = found[index];
		if (date) {
			dates[file] = date;
		}
	}
	return dates;
}

if (!(await hasFullHistory(appDir))) {
	process.stdout.write(
		`${MANIFEST_FILE}: skipped, this clone has no full Git history\n`
	);
	process.exit(0);
}

if (args.has("--check")) {
	const stale = staleEntries(await collect(false), readManifest(appDir));
	if (stale.length > 0) {
		process.stderr.write(
			`${MANIFEST_FILE} is out of date for:\n${stale.map((key) => `  ${key}`).join("\n")}\nRun: bun run --cwd apps/fumadocs timestamps, then commit the file.\n`
		);
		process.exit(1);
	}
	process.stdout.write(`${MANIFEST_FILE}: current\n`);
} else {
	const dates = await collect(args.has("--staged"));
	writeFileSync(
		path.join(appDir, MANIFEST_FILE),
		`${JSON.stringify(dates, null, 2)}\n`
	);
	process.stdout.write(
		`${MANIFEST_FILE}: ${Object.keys(dates).length} pages\n`
	);
}
