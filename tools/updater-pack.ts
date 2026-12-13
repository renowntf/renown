// Writes one Renown build for SourceMod's Updater plugin (updater.smx): the
// update file renown.txt and every file it lists, from a server package
// (tools/build-server-package.sh output, top folder tf/).
//
//   bun tools/updater-pack.ts --package <pkg.tgz | folder holding tf/> --out <dir>
//
// Writes <dir>/builds/<version>/ and prints the version. The version is the
// plugin's own (tools/plugin-build-stamp.ts pluginVersion, this checkout's
// commit), and the run fails unless the package's renown.smx carries it: a
// build Updater would install again and again is never written.
// The host publishes the folder as /sm/renown/builds/<version>/ and points a
// channel (test, stable) at it: <root>/<channel>/<path> answers with
// builds/<pinned version>/<path>, and a rollback pins the previous version.
// scripting/renown/auto_update.inc reads the channels.
//
// Updater downloads each file from the update file's own folder: a file
// listed as Path_SM/<path> comes from <folder of renown.txt>/<path> and is
// saved under addons/sourcemod/. So a build folder holds the SourceMod files
// at plugins/, translations/, gamedata/ and configs/, beside renown.txt.
// Updater writes over the files listed and never
// deletes one. Not listed: extensions (a loaded .so is not swapped under a
// running server), cfg/, maps and the rest of the package, which the game
// autoship installs.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
	copyFile,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { inflateSync } from "node:zlib";

import { Glob } from "bun";

import { aotLock, repoRoot } from "./aot-source";
import { pluginBuildStamp, pluginVersion } from "./plugin-build-stamp";

/** Where the channels live; auto_update.inc's RENOWN_UPDATE_ROOT. */
export const UPDATE_ROOT = "https://renown.tf/sm/renown";
export const CHANNELS = ["test", "stable"] as const;
const COMMITS = "https://github.com/renowntf/renown/commit";
const SM = "tf/addons/sourcemod/";
const PLUGIN_FILE = /^plugins\/[^/]+\.smx$/;
const DATA_FILE = /^(translations|gamedata|configs)\/.+[^/]$/;
// What the host serves in each part of a path.
const SAFE_PART = /^[A-Za-z0-9._+-]+$/;

function servedPart(part: string): boolean {
	return SAFE_PART.test(part) && part !== "." && part !== "..";
}

/** One file Updater keeps current: its path in the package and in a build folder. */
export interface PackFile {
	from: string;
	url: string;
	listed: string;
}

/**
 * How Updater lists, fetches and saves a package file, or null for one it
 * leaves to the game autoship: plugins/*.smx (not plugins/disabled/),
 * translations, gamedata and configs.
 */
export function packFile(from: string): PackFile | null {
	if (!from.startsWith(SM)) {
		return null;
	}
	const url = from.slice(SM.length);
	if (!(PLUGIN_FILE.test(url) || DATA_FILE.test(url))) {
		return null;
	}
	if (!url.split("/").every(servedPart)) {
		throw new Error(
			`${from}: the update host serves only letters, digits and . _ + - in a path`
		);
	}
	const listed = `Path_SM/${url}`;
	// Updater keeps a path in 16 parts of 63 characters and a URL in 255.
	const parts = listed.split("/");
	const longest = Math.max(
		...CHANNELS.map((channel) => `${UPDATE_ROOT}/${channel}/${url}`.length)
	);
	if (
		parts.length > 16 ||
		parts.some((part) => part.length > 63) ||
		longest > 255
	) {
		throw new Error(`${from}: too long a path for Updater`);
	}
	return { from, listed, url };
}

/** renown.txt, in Updater's KeyValues format. */
export function updateFileText(
	version: string,
	commit: string,
	files: readonly PackFile[]
): string {
	const listed = files
		.map((file) => file.listed)
		.sort((a, b) => a.localeCompare(b, "en"));
	return [
		'"Updater"',
		"{",
		'\t"Information"',
		"\t{",
		'\t\t"Version"',
		"\t\t{",
		`\t\t\t"Latest"\t"${version}"`,
		"\t\t}",
		`\t\t"Notes"\t"Renown ${version}"`,
		`\t\t"Notes"\t"${COMMITS}/${commit}"`,
		"\t}",
		'\t"Files"',
		"\t{",
		...listed.map((path) => `\t\t"Plugin"\t"${path}"`),
		"\t}",
		"}",
		"",
	].join("\n");
}

/**
 * Whether a compiled plugin carries a string (its myinfo version): .smx
 * files keep their data zlib-compressed after the header.
 */
export function smxHasString(smx: Buffer, text: string): boolean {
	if (smx.length < 24 || smx.readUInt32LE(0) !== 0x53_50_46_46) {
		throw new Error("not a SourcePawn plugin (.smx)");
	}
	const compression = smx.readUInt8(6);
	const dataOffset = smx.readUInt32LE(20);
	let image = smx;
	if (compression === 1) {
		image = Buffer.concat([
			smx.subarray(0, dataOffset),
			inflateSync(smx.subarray(dataOffset)),
		]);
	} else if (compression !== 0) {
		throw new Error(`unknown .smx compression ${compression}`);
	}
	return image.includes(Buffer.from(`${text}\0`, "utf8"));
}

function listFiles(root: string): string[] {
	return [
		...new Glob("**/*").scanSync({ cwd: root, dot: true, onlyFiles: true }),
	]
		.map((path) => path.replaceAll("\\", "/"))
		.sort((a, b) => a.localeCompare(b, "en"));
}

async function sha256(path: string): Promise<string> {
	return createHash("sha256")
		.update(await readFile(path))
		.digest("hex");
}

function readArgs(argv: readonly string[]) {
	const options = { out: "", package: "" };
	const names = argv.filter((_, index) => index % 2 === 0);
	for (const [index, name] of names.entries()) {
		const value = argv[index * 2 + 1];
		if (value === undefined) {
			throw new Error(`${name} needs a value`);
		}
		if (name === "--package") {
			options.package = resolve(value);
		} else if (name === "--out") {
			options.out = resolve(value);
		} else {
			throw new Error(`unknown option ${name}`);
		}
	}
	if (options.package === "" || options.out === "") {
		throw new Error(
			"usage: bun tools/updater-pack.ts --package <pkg.tgz | folder> --out <dir>"
		);
	}
	return options;
}

/** The folder holding tf/: the package folder, or the .tgz unpacked into a temporary one. */
async function packageRoot(
	path: string
): Promise<{ root: string; done: () => Promise<void> }> {
	if ((await stat(path)).isDirectory()) {
		return { done: async () => undefined, root: path };
	}
	const root = await mkdtemp(join(tmpdir(), "renown-updater-"));
	const tar = spawnSync("tar", ["-xzf", path, "-C", root], {
		encoding: "utf8",
	});
	if (tar.status !== 0) {
		await rm(root, { force: true, recursive: true });
		throw new Error(`tar could not unpack ${path}: ${tar.stderr.trim()}`);
	}
	return { done: () => rm(root, { force: true, recursive: true }), root };
}

async function main() {
	const options = readArgs(process.argv.slice(2));
	const stamp = pluginBuildStamp(
		readFileSync(join(repoRoot, "tools/build-stamp.txt"), "utf8"),
		(await aotLock()).commit,
		new Date()
	);
	const version = pluginVersion(stamp);
	if (!version) {
		throw new Error(
			"this checkout has no commit (local changes?): a local build is never published to Updater"
		);
	}
	const pkg = await packageRoot(options.package);
	try {
		const files = listFiles(pkg.root).flatMap((path) => packFile(path) ?? []);
		const plugin = files.find((file) => file.url === "plugins/renown.smx");
		if (!plugin) {
			throw new Error(`${options.package} has no ${SM}plugins/renown.smx`);
		}
		if (!smxHasString(await readFile(join(pkg.root, plugin.from)), version)) {
			throw new Error(
				`${SM}plugins/renown.smx is not version ${version}: build the package from this checkout`
			);
		}
		const build = join(options.out, "builds", version);
		await rm(build, { force: true, recursive: true });
		const manifest: { path: string; sha256: string }[] = [];
		for (const file of files) {
			const target = join(build, file.url);
			await mkdir(dirname(target), { recursive: true });
			await copyFile(join(pkg.root, file.from), target);
			manifest.push({ path: file.url, sha256: await sha256(target) });
		}
		await writeFile(
			join(build, "renown.txt"),
			updateFileText(version, stamp.commit, files)
		);
		// What the build holds, for people and for checks on the host.
		await writeFile(
			join(build, "build.json"),
			`${JSON.stringify({ commit: stamp.commit, files: manifest, version }, null, "\t")}\n`
		);
		console.error(
			`Updater build ${version}: ${files.length} files in ${build}`
		);
		console.log(version);
	} finally {
		await pkg.done();
	}
}

if (import.meta.main) {
	try {
		await main();
	} catch (error) {
		console.error(
			`updater-pack: ${error instanceof Error ? error.message : String(error)}`
		);
		process.exitCode = 1;
	}
}
