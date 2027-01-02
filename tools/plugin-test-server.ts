// The test server for tools/plugin-test.ts: finding it, compiling the test
// builds with its spcomp, and running it until it quits.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { cp, readdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

import { aotScripting } from "./aot-files";
import { srcdsProcessesIn } from "./srcds-processes";

const repoRoot = resolve(import.meta.dir, "..");
export const scriptingRoot = join(
	repoRoot,
	"game/tf/addons/sourcemod/scripting"
);

/** A setup problem (no server, a server already running, a compile error): exit code 3. */
export class SetupError extends Error {}

export async function exists(path: string): Promise<boolean> {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

/**
 * The servers running from this server folder. A copy of the server in
 * another folder (E:\tf2ds-b) may run at the same time on another port: it
 * has its own plugins folder, so the two runs cannot swap each other's files.
 */
export function runningServers(server: string): string[] {
	// No PowerShell or WMI here: both hung for minutes on the busy owner's
	// machine and failed CI runs (srcds-processes.ts).
	try {
		return srcdsProcessesIn(server).map(
			({ path, pid }) => path ?? `srcds pid ${pid}`
		);
	} catch (error) {
		throw new SetupError(
			error instanceof Error ? error.message : String(error),
			{
				cause: error,
			}
		);
	}
}

export async function hasRipExtension(sourcemod: string): Promise<boolean> {
	for (const folder of ["extensions", "extensions/x64"]) {
		const path = join(sourcemod, folder);
		if (!(await exists(path))) {
			continue;
		}
		const files = await readdir(path);
		if (files.some((file) => /^rip\.ext/i.test(file))) {
			return true;
		}
	}
	return false;
}

export async function compileTestBuild(
	sourcemod: string,
	work: string,
	withRip: boolean,
	source = "renown.sp",
	defines: readonly string[] = ["RENOWN_TESTS=1"],
	// More include folders: the self-test's NavMesh (tools/navmesh-source.ts).
	extraIncludes: readonly string[] = []
) {
	const scripting = join(sourcemod, "scripting");
	const compiler = ["spcomp64.exe", "spcomp.exe", "spcomp64", "spcomp"]
		.map((name) => join(scripting, name))
		.find((path) => existsSync(path));
	if (!compiler) {
		throw new SetupError(`no spcomp in ${scripting}`);
	}
	// The repo's includes, without the ones for extensions the server lacks:
	// with their include the plugin would ask for the extension and not load.
	// AOT's include/ (aot.inc, the API) comes from the AOT checkout.
	const aot = await aotScripting();
	const includes = join(work, "include");
	if (!(await exists(includes))) {
		await cp(join(scriptingRoot, "include"), includes, { recursive: true });
		await cp(join(aot, "include"), includes, { recursive: true });
		await rm(join(includes, "navmesh.inc"), { force: true });
		if (!withRip) {
			await rm(join(includes, "ripext"), { force: true, recursive: true });
			await rm(join(includes, "ripext.inc"), { force: true });
		}
	}
	const output = join(
		work,
		source.replace(/^.*[\\/]/, "").replace(/\.sp$/, ".smx")
	);
	const result = spawnSync(
		compiler,
		[
			source,
			"-i",
			aot,
			...defines,
			// AOT's include/ before SourceMod's, which can hold an older
			// AOT's aot.inc and navfile.inc (tools/compile-sourcemod.ps1).
			"-i",
			join(aot, "include"),
			"-i",
			join(scripting, "include"),
			"-i",
			includes,
			"-i",
			".",
			"-i",
			"third_party/trails-chroma/include",
			"-i",
			"tests",
			...extraIncludes.flatMap((folder) => ["-i", folder]),
			"-o",
			output,
		],
		{ cwd: scriptingRoot, encoding: "utf8" }
	);
	const text = `${result.stdout ?? ""}${result.stderr ?? ""}`;
	if (result.status !== 0 || !(await exists(output))) {
		const errors = text
			.split(/\r?\n/)
			.filter((line) => /error|fatal/i.test(line))
			.slice(0, 30);
		throw new SetupError(`${source} did not compile:\n${errors.join("\n")}`);
	}
	return output;
}

/**
 * The test builds' "server guard:" lines (sv_lan, sv_voiceenable and
 * sv_allowupload as the server had them), each once, for the run's output.
 */
export function serverGuardLines(log: string): string[] {
	return [
		...new Set(
			log.split(/\r?\n/).filter((line) => line.includes("server guard: "))
		),
	];
}

export function serverBinary(server: string): string | null {
	// Renown needs DHooks. A Linux SourceMod without its 64-bit DHooks
	// (SourceMod 1.12) loads the plugins only in the 32-bit server.
	const linux64 = existsSync(
		join(server, "tf/addons/sourcemod/extensions/x64/dhooks.ext.so")
	)
		? ["srcds_run_64"]
		: [];
	const names =
		process.platform === "win32"
			? ["srcds_win64.exe", "srcds.exe"]
			: [...linux64, "srcds_run"];
	return (
		names.map((name) => join(server, name)).find((path) => existsSync(path)) ??
		null
	);
}

/** The exit code of the server's last run; null when it was stopped or unknown. */
let lastServerExitCode: number | null = null;

export function serverExitCode(): number | null {
	return lastServerExitCode;
}

/** An exit code the way Windows names a crash: 0xC0000005 is an access violation. */
export function exitCodeText(code: number | null): string {
	if (code === null) {
		return "exit code unknown";
	}
	const unsigned = code >>> 0;
	const names: Record<number, string> = {
		0xc0000005: "access violation",
		0xc00000fd: "stack overflow",
		0xc0000409: "stack buffer overrun or a fatal engine error",
		0xc000001d: "illegal instruction",
		0xc0000094: "division by zero",
	};
	const name = names[unsigned];
	return unsigned > 0xffff
		? `exit code 0x${unsigned.toString(16).toUpperCase()}${name ? `, ${name}` : ""}`
		: `exit code ${code}`;
}

/** What srcds_run itself printed in its last run on Linux, in the server's folder. */
const SRCDS_LOG = "srcds-run.log";

// The live servers' systemd unit preloads the system's 32-bit libstdc++;
// the test server starts the same way.
const SYSTEM_LIBSTDCPP = "/usr/lib32/libstdc++.so.6";

function linuxServerEnv(): NodeJS.ProcessEnv {
	const libraries = [
		existsSync(SYSTEM_LIBSTDCPP) ? SYSTEM_LIBSTDCPP : "",
		// One more for the server alone (.github/workflows/own-map.yml).
		process.env.RENOWN_SERVER_PRELOAD ?? "",
	].filter(Boolean);
	return libraries.length > 0
		? { ...process.env, LD_PRELOAD: libraries.join(":") }
		: process.env;
}

export function runServer(
	binary: string,
	server: string,
	options: {
		live?: string | null;
		map: string;
		port: number;
		/** What the server is told to do, in place of a test (tools/nav-make.ts). */
		run?: readonly string[];
		selftest: string | null;
		timeoutSeconds: number;
	}
): Promise<"quit" | "timeout"> {
	const test = options.selftest
		? ["-renown_selftest", options.selftest, "-renown_selftest_quit"]
		: options.live
			? ["-renown_test", "-renown_test_live", options.live, "-renown_test_quit"]
			: ["-renown_test", "-renown_test_quit"];
	const run = options.run ?? test;
	const speed = options.live === "sm_renown_test_speed";
	const args = [
		"-game",
		"tf",
		"-console",
		"-condebug",
		// SourceTV only for the check of the run recordings and the measurement
		// of what the server sends.
		...(options.live === "sm_renown_test_demos" || speed
			? ["+tv_enable", "1"]
			: ["-nohltv"]),
		"-port",
		String(options.port),
		"+ip",
		"127.0.0.1",
		// The live servers' 64 slots, for 32 stand-in mercs and 22 robots.
		...(speed ? ["-unrestricted_maxplayers"] : []),
		"+maxplayers",
		speed ? "64" : "32",
		"+sv_lan",
		"1",
		// No voice and no uploads on a test server, whatever its server.cfg
		// says (Security's hold on TF2's voice exploit, 7 Dec 2026).
		"+sv_voiceenable",
		"0",
		"+sv_allowupload",
		"0",
		// An empty TF2 server sleeps, and SourceMod's timers sleep with it.
		"+tf_allow_server_hibernation",
		"0",
		"+map",
		options.map,
		...run,
	];
	const windows = process.platform === "win32";
	const output = windows ? "ignore" : openSync(join(server, SRCDS_LOG), "w");
	return new Promise((resolveRun) => {
		// On Windows srcds needs a console of its own: with no console for its
		// input it stops with "CTextConsoleWin32::GetLine" at once. start /wait
		// gives it one, minimized, and waits for it to quit.
		const child = windows
			? spawn(
					"cmd.exe",
					[
						"/c",
						"start",
						'"renown-plugin-test"',
						"/wait",
						"/min",
						binary,
						...args,
					],
					{
						cwd: server,
						stdio: "ignore",
						windowsHide: true,
						windowsVerbatimArguments: true,
					}
				)
			: // srcds_run starts the server again after a crash unless told
				// not to: a crash must end the run, not loop until the timeout.
				// Its own output is kept: a library it cannot load is named
				// there and not in console.log. -nobreakpad: a crash leaves a core
				// file (tools/plugin-linux.sh reads it), not a dump for Valve.
				spawn(binary, [...args, "-norestart", "-nobreakpad"], {
					cwd: server,
					env: linuxServerEnv(),
					stdio: ["ignore", output, output],
				});
		const timer = setTimeout(() => {
			if (windows && child.pid) {
				// The whole tree: cmd and the srcds it started.
				spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], {
					stdio: "ignore",
				});
			} else {
				child.kill();
			}
			resolveRun("timeout");
		}, options.timeoutSeconds * 1000);
		lastServerExitCode = null;
		child.on("exit", (code) => {
			clearTimeout(timer);
			// cmd's "start /wait" hands on the exit code of srcds.
			lastServerExitCode = code;
			resolveRun("quit");
		});
		child.on("error", () => {
			clearTimeout(timer);
			resolveRun("quit");
		});
	});
}
