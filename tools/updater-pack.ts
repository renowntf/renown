// Writes one Renown build the way live servers fetch it, from a server package
// (tools/package-sourcemod.ps1 output, top folder tf/).
//
//   bun tools/updater-pack.ts --package <pkg.tgz | folder holding tf/> --out <dir>
//
// Writes into <dir>, and prints the version:
//   stable.txt            the version, its commit and time, and every file
//                         with its size and CRC32
//   builds/<version>/...  the files, by their path under tf/
// The version is the plugin's own (tools/plugin-build-stamp.ts pluginVersion,
// this checkout's commit), and the run fails unless the package's renown.smx
// carries it: a build servers would install again and again is never written.
//
// .github/workflows/release.yml puts <dir> on GitHub Pages, and
// scripting/renown_updater.sp on each server reads it there. Not in a build:
// extensions (a loaded .so is not swapped under a running server), cfg/, maps
// and materials, which a full ship of the server package installs.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { crc32, inflateSync } from "node:zlib";

import { Glob } from "bun";

import { aotLock, repoRoot } from "./aot-source";
import {
	type PluginBuildStamp,
	pluginBuildStamp,
	pluginVersion,
} from "./plugin-build-stamp";

const PLUGIN = "addons/sourcemod/plugins/renown.smx";
const FILES = [
	/^addons\/sourcemod\/plugins\/[^/]+\.smx$/,
	/^addons\/sourcemod\/(translations|gamedata|configs)\/.+[^/]$/,
	/^scripts\/population\/.+\.pop$/,
];
// REST in Pawn's certificate list comes with the extension.
const EXTENSION_FILES = "addons/sourcemod/configs/ripext/";
// renown_updater.sp takes the same characters (IsPlainPath), and paths that
// fit its 256.
const SAFE_PATH =
	/^[A-Za-z0-9_+-][A-Za-z0-9._+-]*(\/[A-Za-z0-9_+-][A-Za-z0-9._+-]*)*$/;
const LONGEST_PATH = 200;
// Files earlier builds had: renown_updater.sp (renown_updater/retire.inc)
// deletes them, and takes only these paths. A line ending in / is a folder.
const RETIRED = "addons/sourcemod/configs/renown_retired.txt";
const RETIRABLE = [
	/^addons\/sourcemod\/plugins\/(disabled\/)?[^/]+\.smx$/,
	/^addons\/sourcemod\/(gamedata|translations)\/.+[^/]$/,
	/^addons\/sourcemod\/configs\/[^/]+\/.*$/,
];

// "old name" "new name" of each mission whose file was renamed (#315).
const MISSION_FILES = "addons/sourcemod/configs/renown_mission_files.cfg";
const MISSION_RENAME = /^\s*"([^"]+)"\s+"([^"]+)"\s*$/gm;

/** One file of a build: its path under tf/, its size and its CRC32. */
export interface PackedFile {
	crc: string;
	path: string;
	size: number;
}

/**
 * The path under tf/ of a package file servers fetch, or null for one a full
 * ship installs: plugins/*.smx (not plugins/disabled/), translations,
 * gamedata, configs and missions are fetched.
 */
export function packPath(from: string): string | null {
	const path = from.startsWith("tf/") ? from.slice(3) : "";
	if (
		path.startsWith(EXTENSION_FILES) ||
		!FILES.some((pattern) => pattern.test(path))
	) {
		return null;
	}
	if (!SAFE_PATH.test(path) || path.length > LONGEST_PATH) {
		throw new Error(
			`${from}: servers fetch only paths of letters, digits and . _ + -, up to ${LONGEST_PATH} characters`
		);
	}
	return path;
}

export function packedFile(path: string, data: Buffer): PackedFile {
	return {
		crc: crc32(data).toString(16).padStart(8, "0"),
		path,
		size: data.length,
	};
}

/**
 * The paths configs/renown_retired.txt names. Throws when one is a path the
 * updater refuses, or a file (or a file in a folder) this build still has:
 * servers would delete it.
 */
export function retiredPaths(
	text: string,
	shipped: readonly string[]
): string[] {
	const paths = text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("//"));
	for (const path of paths) {
		const plain = path.endsWith("/") ? path.slice(0, -1) : path;
		if (
			!(
				SAFE_PATH.test(plain) && RETIRABLE.some((pattern) => pattern.test(path))
			)
		) {
			throw new Error(`${RETIRED} names ${path}, a path servers never delete`);
		}
		if (
			shipped.some((file) =>
				path.endsWith("/") ? file.startsWith(path) : file === path
			)
		) {
			throw new Error(
				`${RETIRED} names ${path}, which this build still has: servers would delete it`
			);
		}
	}
	return paths;
}

/**
 * The paths without the old names configs/renown_mission_files.cfg replaced.
 * The AOT sources still bring some missions under the old name, and servers
 * delete those again after every update (renown_updater/retire.inc). The file
 * under the new name is not in a build: like the map it is for, it comes with
 * a full ship (tools/tf-assets).
 */
export function withoutRenamedMissions(
	paths: readonly string[],
	config: string
): string[] {
	const mission = (name: string) => `scripts/population/${name}.pop`;
	const old = new Set(
		[...config.matchAll(MISSION_RENAME)].flatMap(([, from = "", to = ""]) =>
			from === to ? [] : [mission(from)]
		)
	);
	return paths.filter((path) => !old.has(path));
}

/**
 * stable.txt, in SourceMod's KeyValues format. The CRC goes out as "x" plus
 * its 8 hex digits: KeyValues turns a value that reads as a number into one,
 * so "03e93692" came back as a float and "01234567" as 1234567, and the
 * updater refused the whole build. The count is for a list that arrived cut
 * off: KeyValues reads what is there and does not complain.
 */
export function buildText(
	stamp: PluginBuildStamp,
	files: readonly PackedFile[]
): string {
	return [
		'"renown"',
		"{",
		`\t"version" "${pluginVersion(stamp)}"`,
		`\t"commit" "${stamp.commit}"`,
		`\t"time" "${stamp.committedAt}"`,
		`\t"count" "${files.length}"`,
		'\t"files"',
		"\t{",
		...files.map(
			(file, index) =>
				`\t\t"${index}" { "path" "${file.path}" "size" "${file.size}" "crc" "x${file.crc}" }`
		),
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
			"this checkout has no commit (local changes?): a local build is never released"
		);
	}
	const pkg = await packageRoot(options.package);
	try {
		const all = listFiles(pkg.root);
		const packed = all.flatMap((path) => packPath(path) ?? []);
		const paths = packed.includes(MISSION_FILES)
			? withoutRenamedMissions(
					packed,
					await readFile(join(pkg.root, "tf", MISSION_FILES), "utf8")
				)
			: packed;
		if (paths.includes(RETIRED)) {
			retiredPaths(
				await readFile(join(pkg.root, "tf", RETIRED), "utf8"),
				all.flatMap((path) => (path.startsWith("tf/") ? [path.slice(3)] : []))
			);
		}
		if (!paths.includes(PLUGIN)) {
			throw new Error(`${options.package} has no tf/${PLUGIN}`);
		}
		if (!smxHasString(await readFile(join(pkg.root, "tf", PLUGIN)), version)) {
			throw new Error(
				`tf/${PLUGIN} is not version ${version}: build the package from this checkout`
			);
		}
		const build = join(options.out, "builds", version);
		await rm(build, { force: true, recursive: true });
		const files: PackedFile[] = [];
		for (const path of paths) {
			const data = await readFile(join(pkg.root, "tf", path));
			const target = join(build, path);
			await mkdir(dirname(target), { recursive: true });
			await writeFile(target, data);
			files.push(packedFile(path, data));
		}
		await writeFile(join(options.out, "stable.txt"), buildText(stamp, files));
		console.error(`Renown ${version}: ${files.length} files in ${build}`);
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
