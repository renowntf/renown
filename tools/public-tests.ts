// The tests a public checkout can run: all of them but the files listed in
// tools/tf-assets/tests.txt, which open TF2's own files. Those are not in
// this repo. `bun run test` runs everything and needs them in place.
//
//   bun tools/public-tests.ts
//   bun tools/public-tests.ts --tf2-files   with TF2's files in place
//     (tools/tf-assets/fetch.sh): the groups below, and nothing left out.
//     tf2-file-tests.yml runs it on every push.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Glob } from "bun";

const root = resolve(import.meta.dir, "..");

/**
 * Run here file by file: the packages with tests that open TF2 files, and
 * tools/, which is no package. `tests` says where the files are.
 */
const GROUPS = [
	{ dir: "apps/web", name: "web", tests: "src" },
	{
		dir: "packages/game-data",
		name: "@renown/game-data",
		tests: "{src,tests}",
	},
	{ dir: ".", name: null, tests: "tools" },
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

// A test file that no command here reaches never runs, and every check stays
// green: 48 of them did that until January 2027 (tools/ and game-data's src/).
const tracked = spawnSync("git", ["ls-files", "*.test.ts", "*.test.tsx"], {
	cwd: root,
	encoding: "utf8",
});
const found = tracked.stdout.split("\n").filter(Boolean);
if (tracked.status !== 0 || found.length === 0) {
	console.error("git ls-files named no test file");
	process.exit(1);
}
const groupGlobs = GROUPS.map(
	({ dir, tests }) =>
		new Glob(`${dir === "." ? "" : `${dir}/`}${tests}/**/*.test.{ts,tsx}`)
);
const grouped = new Set<string>(GROUPS.map((group) => group.dir));
/** Turbo runs the tests of a workspace with a test script. */
function inTurbo(path: string): boolean {
	const workspace = path.split("/").slice(0, 2).join("/");
	const manifest = join(root, workspace, "package.json");
	return (
		!grouped.has(workspace) &&
		existsSync(manifest) &&
		Boolean(JSON.parse(readFileSync(manifest, "utf8")).scripts?.test)
	);
}
const lost = found.filter(
	(path) => !(groupGlobs.some((glob) => glob.match(path)) || inTurbo(path))
);
if (lost.length > 0) {
	console.error("No command in tools/public-tests.ts runs these test files:");
	console.error(lost.join("\n"));
	process.exit(1);
}

const withFiles = process.argv.includes("--tf2-files");
const skipped = new Set(withFiles ? [] : listed);
let passed =
	withFiles ||
	run(
		[
			"x",
			"turbo",
			"run",
			"test",
			"--continue",
			// "test" depends on the tests of the packages below it (turbo.json), and
			// that would bring back the two packages left out here.
			"--only",
			...GROUPS.flatMap(({ name }) => (name ? [`--filter=!${name}`] : [])),
		],
		root
	);
for (const { dir, tests } of GROUPS) {
	const files = [
		...new Glob(`${tests}/**/*.test.{ts,tsx}`).scanSync({
			cwd: join(root, dir),
		}),
	]
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => !skipped.has(dir === "." ? file : `${dir}/${file}`))
		.sort()
		.map((file) => `./${file}`);
	console.log(`${dir === "." ? tests : dir}: ${files.length} test files`);
	passed = run(["test", ...files], join(root, dir)) && passed;
}
console.log(
	`${skipped.size} test files that open TF2 files were left out (tools/tf-assets/tests.txt)`
);
process.exit(passed ? 0 : 1);
