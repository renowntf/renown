// One map's bot nav mesh, from a test server (issue #2). Run by
// `bash tools/plugin-linux.sh nav`, which installs the server first:
//
//   bun tools/nav-make.ts --server <tf2 server> --map cp_outpost --out <folder>
//
// TF2 ships the mesh of some maps, most of them inside tf2_misc.vpk, and its
// bots read that one before a file in tf/maps. So a mesh TF2 has is copied
// out, never made again: Renown and the bots must read the same one. Only a
// map without one gets a new mesh, made by tests/renown_nav_make.sp.
//
// Writes <folder>/<map>.nav and <folder>/<map>.txt (one line: where the mesh
// is from, areas, bytes, sha256), and leaves the mesh in the server's tf/maps
// for the self-test. Exit codes: 0 a mesh, 1 none, 3 a setup problem.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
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
import { join, resolve } from "node:path";

import {
	compileTestBuild,
	exists,
	hasRipExtension,
	runningServers,
	runServer,
	SetupError,
	serverBinary,
} from "./plugin-test-server";
import { openVpk } from "./tf-vpk";

const TAG = "[NAV MAKE]";
const RUN_FLAG = "-renown_navmake";
const PLUGIN = "renown_nav_make";
const MAP_NAME = /^[a-z0-9_]+$/;
const PORT = 27_165;
const DEFAULT_TIMEOUT_SECONDS = 2400;
/** How often the server's console is read for a reason to stop early. */
const WATCH_MS = 5000;
/** The plugin says something seconds after the map is up, or never will. */
const FIRST_LINE_MS = 300_000;
/** Console lines shown when the plugin gave up. */
const CONSOLE_TAIL = 80;
/** The engine's words when no start point has ground under it. */
const NO_SEEDS = "No valid walkable seed positions";
const GENERATING = "Generating Navigation Mesh";

const NAV_MAGIC = 0xfe_ed_fa_ce;
const NAV_VERSION = 16;

interface NavHeader {
	areas: number;
	/** The size of the .bsp the mesh was made for. */
	bspBytes: number;
}

/** The start of a .nav file as TF2 writes it (the SDK's nav_file.cpp). */
function readNavHeader(data: Buffer): NavHeader {
	if (data.readUInt32LE(0) !== NAV_MAGIC) {
		throw new Error("not a nav mesh");
	}
	const version = data.readUInt32LE(4);
	if (version !== NAV_VERSION) {
		throw new Error(`nav version ${version}, not ${NAV_VERSION}`);
	}
	// After the magic, version and TF2's own version: the .bsp size, one byte
	// "analyzed", the place names, one byte "has unnamed areas", the areas.
	const bspBytes = data.readUInt32LE(12);
	let at = 17;
	const places = data.readUInt16LE(at);
	at += 2;
	for (let place = 0; place < places; place++) {
		at += 2 + data.readUInt16LE(at);
	}
	return { areas: data.readUInt32LE(at + 1), bspBytes };
}

function readArgs(argv: readonly string[]) {
	const options = {
		map: "",
		out: "",
		server: "",
		timeoutSeconds: DEFAULT_TIMEOUT_SECONDS,
	};
	for (let index = 0; index < argv.length; index += 2) {
		const name = argv[index];
		const value = argv[index + 1];
		if (value === undefined) {
			throw new SetupError(`${name} needs a value`);
		}
		if (name === "--map") {
			options.map = value;
		} else if (name === "--out") {
			options.out = resolve(value);
		} else if (name === "--server") {
			options.server = resolve(value);
		} else if (name === "--timeout") {
			options.timeoutSeconds = Number.parseInt(value, 10);
		} else {
			throw new SetupError(`unknown option ${name}`);
		}
	}
	if (!MAP_NAME.test(options.map)) {
		throw new SetupError("--map takes a plain map name (a-z, 0-9 and _)");
	}
	if (!(options.out && options.server && options.timeoutSeconds > 0)) {
		throw new SetupError("--out, --server and a --timeout over 0 are needed");
	}
	return options;
}

/** The mesh TF2 itself has for a map, from where its bots would read it. */
async function ownMesh(tf: string, map: string) {
	const pack = join(tf, "tf2_misc_dir.vpk");
	if (!(await exists(pack))) {
		throw new SetupError(`no ${pack}: TF2's own meshes cannot be looked up`);
	}
	const packed = openVpk(pack).read(`maps/${map}.nav`);
	if (packed) {
		return { data: packed, source: "TF2's own (tf2_misc.vpk)" };
	}
	const loose = join(tf, "maps", `${map}.nav`);
	if (await exists(loose)) {
		return { data: await readFile(loose), source: "TF2's own (tf/maps)" };
	}
	return null;
}

async function readConsole(path: string): Promise<string> {
	return (await exists(path)) ? await readFile(path, "utf8") : "";
}

/** Why the server will never finish, or null while it may. */
function stuckReason(log: string, elapsedMs: number): string | null {
	if (log.lastIndexOf(NO_SEEDS) > log.lastIndexOf(GENERATING)) {
		return "no start point has ground under it";
	}
	if (elapsedMs > FIRST_LINE_MS && !log.includes(TAG)) {
		return `${PLUGIN}.smx never started`;
	}
	return null;
}

/**
 * srcds_run starts srcds_linux as a child, which outlives it when the run is
 * stopped. The flag is on no other server's command line.
 */
function stopServer() {
	spawnSync("pkill", ["-KILL", "-f", "--", RUN_FLAG], { stdio: "ignore" });
}

/** Makes the mesh in a test server; null when none came out of it. */
async function makeMesh(
	server: string,
	map: string,
	timeoutSeconds: number
): Promise<Buffer | null> {
	const tf = join(server, "tf");
	const sourcemod = join(tf, "addons/sourcemod");
	const binary = serverBinary(server);
	if (!binary) {
		throw new SetupError(`no srcds in ${server}`);
	}
	if (runningServers(server).length > 0) {
		throw new SetupError("a TF2 server already runs from this folder");
	}
	const saved = join(tf, "maps", `${map}.nav`);
	const best = `${saved}.best`;
	const consoleLog = join(tf, "console.log");
	const plugin = join(sourcemod, "plugins", `${PLUGIN}.smx`);
	const work = await mkdtemp(join(tmpdir(), "renown-nav-make-"));
	let watch: ReturnType<typeof setInterval> | undefined;
	try {
		const build = await compileTestBuild(
			sourcemod,
			work,
			await hasRipExtension(sourcemod),
			`tests/${PLUGIN}.sp`,
			[]
		);
		await copyFile(build, plugin);
		await rm(consoleLog, { force: true });
		await rm(best, { force: true });
		console.log(
			`making the mesh of ${map} (up to ${Math.round(timeoutSeconds / 60)} min)`
		);
		const startedAt = Date.now();
		watch = setInterval(async () => {
			const log = await readConsole(consoleLog);
			const reason = stuckReason(log, Date.now() - startedAt);
			if (reason) {
				console.log(`stopping the server: ${reason}`);
				clearInterval(watch);
				stopServer();
			}
		}, WATCH_MS);
		const ending = await runServer(binary, server, {
			map,
			port: PORT,
			run: [RUN_FLAG],
			selftest: null,
			timeoutSeconds,
		});
		const log = await readConsole(consoleLog);
		for (const line of log.split(/\r?\n/)) {
			if (line.includes(TAG) || /^Generation complete/.test(line)) {
				console.log(line);
			}
		}
		if (log.includes(`${TAG} FAILED`)) {
			// A file may still be there, but nobody checked it reaches the spawns.
			console.log("last console lines:");
			console.log(log.split(/\r?\n/).slice(-CONSOLE_TAIL).join("\n"));
			return null;
		}
		if (ending === "timeout") {
			console.log("out of time: the best mesh so far is used, if any");
		}
		// The best mesh waits beside the last one until the plugin is done.
		const path = [best, saved].find((file) => existsSync(file));
		return path ? await readFile(path) : null;
	} finally {
		clearInterval(watch);
		stopServer();
		await rm(plugin, { force: true });
		await rm(best, { force: true });
		await rm(work, { force: true, recursive: true });
	}
}

async function main(): Promise<number> {
	const { map, out, server, timeoutSeconds } = readArgs(process.argv.slice(2));
	const tf = join(server, "tf");
	const bsp = join(tf, "maps", `${map}.bsp`);
	if (!(await exists(bsp))) {
		throw new SetupError(`the TF2 server has no map ${map}`);
	}
	const bspBytes = (await stat(bsp)).size;
	const own = await ownMesh(tf, map);
	const made = own ? null : await makeMesh(server, map, timeoutSeconds);
	const data = own?.data ?? made;
	if (!data) {
		console.log(`${map}: no nav mesh was made`);
		return 1;
	}
	const header = readNavHeader(data);
	if (header.areas === 0) {
		console.log(`${map}: the nav mesh has no areas`);
		return 1;
	}
	if (header.bspBytes !== bspBytes) {
		console.log(
			`${map}: the mesh is for a ${header.bspBytes} byte map, the server's has ${bspBytes}`
		);
		// TF2 ships such meshes and plays them; a new one must fit.
		if (!own) {
			return 1;
		}
	}
	const sha256 = createHash("sha256").update(data).digest("hex");
	const line = `${own?.source ?? "made here"}, ${header.areas} areas, ${data.length} bytes, sha256 ${sha256}`;
	await mkdir(out, { recursive: true });
	await writeFile(join(tf, "maps", `${map}.nav`), data);
	await writeFile(join(out, `${map}.nav`), data);
	await writeFile(join(out, `${map}.txt`), `${line}\n`);
	console.log(`${map}: nav mesh ${line}`);
	return 0;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof SetupError ? 3 : 1;
}
