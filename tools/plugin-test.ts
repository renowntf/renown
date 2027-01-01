// Runs the Renown plugin's unit tests (scripting/renown/tests.inc) on a local
// TF2 dedicated server, the way SourceMod tests its own plugins: the checks
// use SourceMod's testing.inc and run inside a real server.
//
//   bun tools/plugin-test.ts [--server <dir>] [--map <map>] [--port <n>]
//                            [--timeout <seconds>] [--live <check>]
//
// --live runs one in-game check instead of the unit suites: the test build's
// sm_renown_test_<check> command (weaponlooks, tfloadout, heads, revive, roster, aotside, sidequest, mastery, gauntlet, story, demos), which spawns
// stand-in mercs or loads a mission, and prints "<name> live: PASS|FAIL ..." lines.
// --live speed is a plugin of its own (tests/renown_speed.sp): it measures the
// server's work in each tick with 6, 10 and 32 stand-in mercs, about 10 minutes.
//
// --server is the TF2 server folder (the one holding srcds_win64.exe or
// srcds_run), default $RENOWN_TEST_SERVER or E:\tf2ds. Steps:
//   1. writes data/renown_test_fixtures.cfg from game-data's own rules, so
//      the plugin is checked against the same robot ids, XP levels, UTC
//      dates and modifiers as the API;
//   2. compiles renown.sp with RENOWN_TESTS=1 with the server's own spcomp
//      (without the REST in Pawn include when the server lacks that
//      extension, so the plugin still loads);
//   3. puts the test build in place of plugins/renown.smx, and the pinned
//      AOT's aot.smx, configs and missions (tools/aot-source.ts; AOT_DIR for
//      a local AOT checkout) in place of the server's (--selftest also
//      puts in the release's navmesh.smx, tools/navmesh-source.ts, and builds
//      renown.smx with its include, as the live servers run), starts the
//      server with -renown_test -renown_test_quit, and waits for it to quit;
//   4. puts the server's own renown.smx, aot.smx, configs and missions back, always;
//   5. reads tf/console.log and prints every failed check.
//
// Exit codes: 0 all passed, 1 a check failed, 2 the run did not finish (the
// plugin did not load, the server crashed or timed out), 3 the setup is wrong
// (no server, a server already running, compile error).
//
// Never point it at a live server: it replaces renown.smx while it runs.

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { aotRuntimeFiles } from "./aot-files";
import { navmeshSource } from "./navmesh-source";
import { fixturesText } from "./plugin-test-fixtures";
import { gauntletTestMission } from "./plugin-test-fixtures-gauntlet";
import { pluginInstaller } from "./plugin-test-install";
import {
	compileTestBuild,
	exists,
	exitCodeText,
	hasRipExtension,
	runningServers,
	runServer,
	serverBinary,
	serverExitCode,
	serverGuardLines,
	SetupError,
} from "./plugin-test-server";
import {
	exceptionLines,
	profileLines,
	SPEED_DEFINES,
	SPEED_DRIVER,
	SPEED_SECONDS,
} from "./plugin-test-speed";
import {
	DEFAULT_SELFTEST,
	errorLogSizesNow,
	newErrorLogLines,
	reportSelfTest,
	SELFTEST_TAG,
} from "./plugin-test-selftest";
import { WAVE_SCHEDULES, waveSchedulesText } from "./plugin-test-waves";

const TAG = "[RENOWN TEST]";
const EXPECTED_FAILURE = "harness (expected failure)";
/** The in-game checks --live can run (the test build's sm_renown_test_<name>). */
const LIVE_CHECKS: readonly string[] = [
	"weaponlooks",
	"tfloadout",
	"heads",
	"revive",
	"spells",
	"tanks",
	"bosses",
	"roster",
	"radar",
	"botshop",
	"menus",
	"aotside",
	"sidequest",
	"mastery",
	"gauntlet",
	"story",
	"demos",
	"speed",
];
const SPEED = "sm_renown_test_speed";

function readArgs(argv: readonly string[]) {
	const options = {
		live: null as string | null,
		map: "mvm_decoy",
		port: 27_165,
		selftest: null as string | null,
		server: process.env.RENOWN_TEST_SERVER ?? "E:\\tf2ds",
		timeoutSeconds: 0,
	};
	for (let index = 0; index < argv.length; index += 2) {
		const name = argv[index];
		const value = argv[index + 1];
		if (name === "--selftest") {
			// The entry list is optional.
			if (value === undefined || value.startsWith("--")) {
				options.selftest = DEFAULT_SELFTEST;
				index -= 1;
			} else {
				if (!/^[A-Za-z0-9_@+#,!=]+$/.test(value)) {
					throw new SetupError(
						"--selftest takes entries such as mvm_decoy@expedition#6,ctf_2fort"
					);
				}
				options.selftest = value;
			}
			continue;
		}
		if (value === undefined) {
			throw new SetupError(`${name} needs a value`);
		}
		if (name === "--server") {
			options.server = value;
		} else if (name === "--map") {
			if (!/^[A-Za-z0-9_]+$/.test(value)) {
				throw new SetupError("--map takes a plain map name");
			}
			options.map = value;
		} else if (name === "--live") {
			if (!LIVE_CHECKS.includes(value)) {
				throw new SetupError(`--live takes one of ${LIVE_CHECKS.join(", ")}`);
			}
			options.live = `sm_renown_test_${value}`;
		} else if (name === "--port") {
			options.port = Number.parseInt(value, 10);
		} else if (name === "--timeout") {
			options.timeoutSeconds = Number.parseInt(value, 10);
		} else {
			throw new SetupError(`unknown option ${name}`);
		}
	}
	if (options.timeoutSeconds <= 0) {
		options.timeoutSeconds = options.selftest
			? selftestSeconds(options.selftest)
			: options.live === SPEED
				? SPEED_SECONDS
				: 240;
	}
	return options;
}

/**
 * The self-test's time limit: 18 minutes an entry, at least 90. The whole
 * default list (ten entries, every AOT map with all its waves) takes about two
 * hours, so a flat 90 minutes cut the nightly run short on 13 Dec 2026.
 */
function selftestSeconds(entries: string): number {
	const count = entries.split(",").filter((entry) => entry.trim()).length;
	return Math.max(90, 18 * count) * 60;
}

// ------------------------------------------------------------- results

/**
 * Prints an in-game check's lines; 0 when it finished with nothing failed,
 * 1 when a check failed, 2 when it never finished.
 */
function reportLive(log: string, ending: "quit" | "timeout"): number {
	const lines = log.split(/\r?\n/);
	const start = lines.findLastIndex((line) =>
		line.includes(`${TAG} START live`)
	);
	const run = start === -1 ? [] : lines.slice(start);
	const shown = run.filter(
		(line) =>
			line.includes(" live: ") ||
			line.startsWith(`${TAG} PASS`) ||
			line.startsWith(`${TAG} FAIL`) ||
			(/^\[\d+\] /.test(line) && line.includes(" FAIL: "))
	);
	for (const line of shown) {
		console.log(line);
	}
	const done = run.find((line) => / live: DONE failed=\d+/.test(line));
	if (!done) {
		console.log(
			ending === "timeout"
				? "the live check timed out"
				: "the live check did not finish"
		);
		for (const line of lines.slice(-30)) {
			console.log(`  ${line}`);
		}
		return 2;
	}
	const suiteFailed = run.some((line) => line.startsWith(`${TAG} FAIL`));
	return /failed=0\b/.test(done) && !suiteFailed ? 0 : 1;
}

function readResults(log: string) {
	const lines = log.split(/\r?\n/);
	const start = lines.findLastIndex((line) => line.includes(`${TAG} START`));
	const run = start === -1 ? [] : lines.slice(start);
	const checks = run.filter((line) => /^\[\d+\] /.test(line));
	const failed = checks.filter(
		(line) => line.includes(" FAIL: ") && !line.includes(EXPECTED_FAILURE)
	);
	const passed = checks.filter((line) => line.endsWith(" OK"));
	const done = run.find((line) => line.includes(`${TAG} DONE`));
	const suites = run.filter(
		(line) =>
			line.startsWith(`${TAG} PASS`) ||
			line.startsWith(`${TAG} FAIL`) ||
			line.startsWith(`${TAG} INFO`)
	);
	// The harness's own expected failure leaves a whole trace on every run:
	// its "Blaming" and "Call stack" lines go with its first line.
	let expected = false;
	const errors = run.filter((line) => {
		if (line.includes("Exception reported")) {
			expected = line.includes(EXPECTED_FAILURE);
			return !expected;
		}
		return !expected && /\[SM\] (Blaming|Call stack)/.test(line);
	});
	return {
		// What a suite measured, such as a cost in milliseconds.
		benches: run.filter((line) => line.startsWith(`${TAG} BENCH`)),
		done,
		errors,
		failed,
		passed,
		started: start !== -1,
		suites,
		tail: lines.slice(-40),
	};
}

async function main(): Promise<number> {
	const options = readArgs(process.argv.slice(2));
	const server = resolve(options.server);
	const sourcemod = join(server, "tf/addons/sourcemod");
	if (!(await exists(sourcemod))) {
		throw new SetupError(`no SourceMod in ${server}`);
	}
	const binary = serverBinary(server);
	if (!binary) {
		throw new SetupError(`no srcds in ${server}`);
	}
	const running = runningServers(server);
	if (running.length > 0) {
		throw new SetupError(
			`a TF2 server is already running (${running.join(", ")}); stop it first, the run replaces renown.smx`
		);
	}

	const fixtures = join(sourcemod, "data/renown_test_fixtures.cfg");
	await mkdir(join(sourcemod, "data"), { recursive: true });
	await writeFile(fixtures, fixturesText(), "utf8");
	// A generated mission as the API answers it, for --live gauntlet.
	await writeFile(
		join(sourcemod, "data/renown_gauntlet_test.pop"),
		gauntletTestMission(),
		"utf8"
	);

	const work = await mkdtemp(join(tmpdir(), "renown-plugin-test-"));
	// Every file the run replaces is put back after (plugin-test-install.ts).
	const { install, installRuntime, parkTestPlugins, restore } =
		pluginInstaller(server, sourcemod, work);
	try {
		const withRip = await hasRipExtension(sourcemod);
		console.log(
			`compiling the test build${withRip ? "" : " (without REST in Pawn: the server lacks it)"}`
		);
		// Renown's gamedata and the pinned AOT, as a deploy has them.
		await installRuntime(withRip);
		if (options.selftest) {
			// The NavMesh plugin the live servers load: Renown takes its hiding
			// spots for bosses and the Extraction Teleporter, as it does live.
			const navmesh = await navmeshSource();
			const navmeshInclude = join(navmesh, "include");
			await install(
				await compileTestBuild(
					sourcemod,
					work,
					withRip,
					join(navmesh, "navmesh.sp"),
					[],
					[navmeshInclude]
				),
				"navmesh.smx"
			);
			// The bot stand-ins count for robots, contracts, bosses and the
			// escort (RENOWN_ROBOT_TEST, RENOWN_ESCORT_TEST).
			const build = await compileTestBuild(
				sourcemod,
				work,
				withRip,
				"renown.sp",
				["RENOWN_TESTS=1", "RENOWN_ROBOT_TEST=1", "RENOWN_ESCORT_TEST=1"],
				[navmeshInclude]
			);
			const selftest = await compileTestBuild(
				sourcemod,
				work,
				withRip,
				"tests/renown_aot_selftest.sp",
				[]
			);
			await install(build, "renown.smx");
			await install(selftest, "renown_aot_selftest.smx");
			const schedules = join(work, WAVE_SCHEDULES);
			await writeFile(schedules, waveSchedulesText(await aotRuntimeFiles()));
			await install(schedules, WAVE_SCHEDULES, "data");
			// The server's renown.cfg sets renown_mode on every map start. The
			// self-test plugin puts each entry's mode back itself, so the
			// server's config is left alone.
		} else if (options.live === SPEED) {
			await install(
				await compileTestBuild(
					sourcemod,
					work,
					withRip,
					"renown.sp",
					SPEED_DEFINES
				),
				"renown.smx"
			);
			await install(
				await compileTestBuild(sourcemod, work, withRip, SPEED_DRIVER, []),
				"renown_speed.smx"
			);
		} else {
			await install(
				await compileTestBuild(sourcemod, work, withRip),
				"renown.smx"
			);
		}

		const parked = await parkTestPlugins();
		if (parked.length > 0) {
			console.log(`left out, test plugins of another check: ${parked.join(", ")}`);
		}

		const consoleLog = join(server, "tf/console.log");
		await rm(consoleLog, { force: true });
		const errorLogSizes = await errorLogSizesNow(sourcemod);
		console.log(
			options.selftest
				? `self-test: ${options.selftest.split(",").join(", ")} (up to ${Math.round(options.timeoutSeconds / 60)} min)`
				: `running ${options.live ?? "the unit tests"} on ${options.map}, port ${options.port} (up to ${options.timeoutSeconds}s)`
		);
		if (options.selftest) {
			// A map that takes the server down must not end the suite: the
			// entry is marked failed and the server starts again for the rest.
			let remaining = options.selftest.split(",");
			let combined = "";
			let ending: "quit" | "timeout" = "quit";
			for (;;) {
				await rm(consoleLog, { force: true });
				ending = await runServer(binary, server, {
					...options,
					selftest: remaining.join(","),
				});
				const part = (await exists(consoleLog))
					? await readFile(consoleLog, "utf8")
					: "";
				combined += part;
				if (
					ending === "timeout" ||
					part.includes(`${SELFTEST_TAG} suite finished`)
				) {
					break;
				}
				// The first map change is the baseline map, the next ones the entries.
				const changes = part
					.split(/\r?\n/)
					.filter((line) => /\[AOT TEST\] changing to /.test(line)).length;
				const index = changes - 2;
				if (index < 0 || index >= remaining.length) {
					break;
				}
				const stopped = remaining[index];
				combined += `\n${SELFTEST_TAG} FAIL ${stopped} server: the server stopped while this entry ran (a crash; ${exitCodeText(serverExitCode())})\n`;
				combined += `${SELFTEST_TAG} map done: ${stopped}: the server stopped\n`;
				remaining = remaining.slice(index + 1);
				if (remaining.length === 0) {
					combined += `${SELFTEST_TAG} suite finished\n`;
					break;
				}
				console.log(
					`the server stopped on ${stopped}; starting it again for ${remaining.join(", ")}`
				);
			}
			for (const line of serverGuardLines(combined)) {
				console.log(line);
			}
			return reportSelfTest(
				combined,
				ending,
				options.timeoutSeconds,
				await newErrorLogLines(sourcemod, errorLogSizes)
			);
		}
		const ending = await runServer(binary, server, options);
		const log = (await exists(consoleLog))
			? await readFile(consoleLog, "utf8")
			: "";
		for (const line of serverGuardLines(log)) {
			console.log(line);
		}
		if (options.live === SPEED) {
			for (const line of [...profileLines(log), ...exceptionLines(log)]) {
				console.log(line);
			}
		}
		if (options.live) {
			return reportLive(log, ending);
		}
		const results = readResults(log);

		for (const line of [...results.suites, ...results.benches]) {
			console.log(line);
		}
		for (const line of results.failed) {
			console.log(line);
		}
		// SourceMod's error trace, only when something went wrong.
		if (results.failed.length > 0 || !results.done) {
			for (const line of results.errors) {
				console.log(line);
			}
		}
		if (!results.done) {
			console.log(
				ending === "timeout"
					? `the server did not finish within ${options.timeoutSeconds}s`
					: `the run did not finish: the server stopped (${exitCodeText(serverExitCode())})`
			);
			console.log(
				results.started
					? "it stopped part way. Last console lines:"
					: "the tests never started. Last console lines:"
			);
			for (const line of results.tail) {
				console.log(`  ${line}`);
			}
			return 2;
		}
		console.log(results.done);
		console.log(
			`${results.passed.length} checks passed, ${results.failed.length} failed`
		);
		return results.failed.length === 0 && /failed=0\b/.test(results.done)
			? 0
			: 1;
	} finally {
		await restore();
		await rm(work, { force: true, recursive: true });
	}
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = error instanceof SetupError ? 3 : 2;
}
