// Copies titan.tf's stage (hype packages/tf-stage/src) into
// apps/web/src/lib/tf-stage and rewrites its manifest (VENDORED.json): the
// hype commit and the sha256 of every file.
//
//   bun tools/tf-stage-sync.ts <hype checkout>
//
// Only committed code is copied: the checkout's packages/tf-stage/src must
// have no uncommitted change. A change to the stage goes into hype first,
// then this copies it over; never edit the vendored files in Renown
// (apps/web/src/lib/tf-stage-vendor.test.ts fails when they differ).

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
	lfText,
	MANIFEST_NAME,
	moduleClosure,
	SOURCE_PATH,
	SOURCE_REPO,
	textHash,
	VENDOR_DIR,
	type VendorManifest,
	vendoredFiles,
} from "../apps/web/src/lib/tf-stage-renown/vendor";

const [checkout] = process.argv.slice(2);
if (!checkout) {
	console.error("usage: bun tools/tf-stage-sync.ts <hype checkout>");
	process.exit(1);
}

function git(...args: string[]): string {
	const run = spawnSync("git", ["-C", resolve(checkout), ...args], {
		encoding: "utf8",
	});
	if (run.status !== 0) {
		throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
	}
	return run.stdout.trim();
}

if (git("status", "--porcelain", "--", SOURCE_PATH)) {
	console.error(
		`${SOURCE_PATH} has uncommitted changes; commit them in hype first.`
	);
	process.exit(1);
}
const commit = git("rev-parse", "HEAD");
const source = join(resolve(checkout), SOURCE_PATH);
const files = moduleClosure(source);

mkdirSync(VENDOR_DIR, { recursive: true });
for (const name of vendoredFiles()) {
	if (!files.has(name)) {
		rmSync(join(VENDOR_DIR, name));
	}
}
const manifest: VendorManifest = {
	commit,
	files: {},
	path: SOURCE_PATH,
	source: SOURCE_REPO,
};
for (const name of [...files.keys()].sort()) {
	const text = lfText(files.get(name) as string);
	writeFileSync(join(VENDOR_DIR, name), text);
	manifest.files[name] = textHash(text);
}
writeFileSync(
	join(VENDOR_DIR, MANIFEST_NAME),
	`${JSON.stringify(manifest, null, "\t")}\n`
);
console.log(
	`${files.size} files from ${SOURCE_REPO} ${commit} into ${VENDOR_DIR}`
);
