// The tests a public checkout can run: all of them but the files listed in
// tools/tf-assets/tests.txt, which open TF2's own files. Those are not in
// this repo. `bun run test` runs everything and needs them in place.
//
//   bun tools/public-tests.ts
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Glob } from "bun";

const root = resolve(import.meta.dir, "..");

/** The packages with tests that open TF2 files, and where their tests are. */
const PACKAGES = [
	{ dir: "apps/web", name: "web", tests: "src" },
	{ dir: "packages/game-data", name: "@renown/game-data", tests: "tests" },
] as const;

function run(args: string[], cwd: string): boolean {
	return (
		spawnSync(process.execPath, args, { cwd, stdio: "inherit" }).status === 0
	);
}

const listed = readFileSync(join(root, "tools/tf-assets/tests.txt"), "utf8")
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line && !line.startsWith("#"));

// A path that moved would hide nothing and say nothing.
const gone = listed.filter((path) => !existsSync(join(root, path)));
if (gone.length > 0) {
	console.error(`Not a file any more (tools/tf-assets/tests.txt):`);
	console.error(gone.join("\n"));
	process.exit(1);
}

const skipped = new Set(listed);
let passed = run(
	[
		"x",
		"turbo",
		"run",
		"test",
		"--continue",
		// "test" depends on the tests of the packages below it (turbo.json), and
		// that would bring back the two packages left out here.
		"--only",
		...PACKAGES.map((entry) => `--filter=!${entry.name}`),
	],
	root
);
for (const { dir, tests } of PACKAGES) {
	const files = [
		...new Glob(`${tests}/**/*.test.{ts,tsx}`).scanSync({
			cwd: join(root, dir),
		}),
	]
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => !skipped.has(`${dir}/${file}`))
		.sort()
		.map((file) => `./${file}`);
	console.log(`${dir}: ${files.length} test files`);
	passed = run(["test", ...files], join(root, dir)) && passed;
}
console.log(
	`${skipped.size} test files that open TF2 files were left out (tools/tf-assets/tests.txt)`
);
process.exit(passed ? 0 : 1);
