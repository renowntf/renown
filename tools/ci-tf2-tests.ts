// The plugin tests that need a real TF2 server, the way CI runs them
// (the tf2-tests workflow in the private renowntf/renown-ci repo). It runs the same on a dev machine, so a
// red CI run repeats locally with one command:
//
//   bun tools/ci-tf2-tests.ts [--suite unit|selftest|all] [--entries <list>]
//                             [--server <dir>] [--port <n>] [--report <dir>]
//                             [--min-free-gb <n>] [--wait-minutes <n>]
//
// --suite unit runs Renown's unit tests (tools/plugin-test.ts), selftest the
// AOT self-test (plugin-test.ts --selftest, every default entry or
// --entries), all both. --server defaults to $RENOWN_CI_SERVER, set by the
// CI runner on its Azure build VM: a TF2 server folder that belongs to CI
// alone, since the run swaps its plugins. Steps:
//   1. takes the server's lock (CI-LOCK.txt), waiting for another run;
//   2. waits until the machine has --min-free-gb memory free (3);
//   3. deletes the server's logs older than a week;
//   4. runs each suite, printing its output and saving it with the server's
//      console log in --report;
//   5. writes the result to the GitHub job summary when there is one;
//   6. gives the lock back, always.
//
// Exit codes: those of plugin-test.ts (0 passed, 1 a check failed, 2 the run
// did not finish, 3 the setup is wrong), the worst of the suites; 3 also when
// the server or the memory was not free in time.

import { spawn } from "node:child_process";
import {
	appendFile,
	copyFile,
	mkdir,
	readdir,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";

import { repoRoot } from "./aot-source";
import { takeServerLock, WaitTimeout, waitForMemory } from "./ci-tf2-lock";
import { exists } from "./plugin-test-server";

const SUITES = ["unit", "selftest"] as const;
type Suite = (typeof SUITES)[number];
const LOG_DAYS = 7;
/** Lines of a suite's output that go into the job summary. */
const SUMMARY_LINE =
	/FAIL|WARN|map done|checks passed|did not finish|never started|error log|Exception|stopped|^\[RENOWN TEST\] (PASS|DONE)/;
const MAX_SUMMARY_LINES = 80;
const LINE_BREAK = /\r?\n/;

interface Options {
	entries: string;
	minFreeGb: number;
	port: number;
	report: string;
	server: string;
	suites: Suite[];
	waitMinutes: number;
}

function readSuites(value: string): Suite[] {
	if (value === "all") {
		return [...SUITES];
	}
	if (!SUITES.includes(value as Suite)) {
		throw new Error(`--suite takes ${SUITES.join(", ")} or all`);
	}
	return [value as Suite];
}

/** What each option sets. */
const OPTION_SETTERS: Record<
	string,
	(options: Options, value: string) => void
> = {
	"--entries": (options, value) => {
		options.entries = value.trim();
	},
	"--min-free-gb": (options, value) => {
		options.minFreeGb = Number.parseFloat(value);
	},
	"--port": (options, value) => {
		options.port = Number.parseInt(value, 10);
	},
	"--report": (options, value) => {
		options.report = resolve(value);
	},
	"--server": (options, value) => {
		options.server = value;
	},
	"--suite": (options, value) => {
		options.suites = readSuites(value);
	},
	"--wait-minutes": (options, value) => {
		options.waitMinutes = Number.parseFloat(value);
	},
};

function readArgs(argv: readonly string[]): Options {
	const options: Options = {
		entries: "",
		// A 32-slot test server uses about 2 GB, plus 1 GB of headroom.
		minFreeGb: 3,
		port: 27_290,
		report: join(repoRoot, "tf2-report"),
		server: process.env.RENOWN_CI_SERVER ?? "",
		suites: [...SUITES],
		waitMinutes: 60,
	};
	for (let index = 0; index < argv.length; index += 2) {
		const name = argv[index] ?? "";
		const value = argv[index + 1];
		const set = OPTION_SETTERS[name];
		if (!set) {
			throw new Error(`unknown option ${name}`);
		}
		if (value === undefined) {
			throw new Error(`${name} needs a value`);
		}
		set(options, value);
	}
	if (!options.server) {
		throw new Error("--server or RENOWN_CI_SERVER is required");
	}
	return { ...options, server: resolve(options.server) };
}

/** Deletes the server's log files older than LOG_DAYS, so a CI server does not fill up. */
async function pruneLogs(server: string) {
	const cutoff = Date.now() - LOG_DAYS * 24 * 3_600_000;
	const pruneFile = async (file: string) => {
		const info = await stat(file);
		if (info.isFile() && info.mtimeMs < cutoff) {
			await rm(file, { force: true });
		}
	};
	const pruneFolder = async (folder: string) => {
		const path = join(server, folder);
		if (await exists(path)) {
			const names = await readdir(path);
			await Promise.all(names.map((name) => pruneFile(join(path, name))));
		}
	};
	await Promise.all(["tf/logs", "tf/addons/sourcemod/logs"].map(pruneFolder));
}

/** Runs plugin-test.ts with args, printing its output as it comes; its exit code and output. */
function runPluginTest(
	args: string[]
): Promise<{ code: number; output: string }> {
	return new Promise((done) => {
		const child = spawn(process.execPath, ["tools/plugin-test.ts", ...args], {
			cwd: repoRoot,
		});
		let output = "";
		const take = (chunk: Buffer, to: NodeJS.WriteStream) => {
			output += chunk.toString("utf8");
			to.write(chunk);
		};
		child.stdout.on("data", (chunk: Buffer) => take(chunk, process.stdout));
		child.stderr.on("data", (chunk: Buffer) => take(chunk, process.stderr));
		child.on("error", (error) =>
			done({ code: 3, output: `${output}${error.message}\n` })
		);
		child.on("close", (code) => done({ code: code ?? 2, output }));
	});
}

function suiteArgs(suite: Suite, options: Options): string[] {
	const args = ["--server", options.server, "--port", String(options.port)];
	if (suite === "selftest") {
		args.push("--selftest", ...(options.entries ? [options.entries] : []));
	}
	return args;
}

const RESULT_TEXT: Record<number, string> = {
	0: "passed",
	1: "a check failed",
	2: "did not finish",
	3: "setup error",
};

async function writeSummary(
	results: { suite: Suite; code: number; output: string }[]
) {
	const file = process.env.GITHUB_STEP_SUMMARY;
	if (!file) {
		return;
	}
	const parts = ["## TF2 server tests", ""];
	for (const { suite, code, output } of results) {
		parts.push(`### ${suite}: ${RESULT_TEXT[code] ?? `exit code ${code}`}`, "");
		const lines = output
			.split(LINE_BREAK)
			.filter((line) => SUMMARY_LINE.test(line));
		if (lines.length > 0) {
			parts.push("```", ...lines.slice(0, MAX_SUMMARY_LINES), "```", "");
		}
	}
	await appendFile(file, `${parts.join("\n")}\n`, "utf8");
}

async function main(): Promise<number> {
	const options = readArgs(process.argv.slice(2));
	if (!(await exists(join(options.server, "tf/addons/sourcemod")))) {
		console.error(`no TF2 server with SourceMod in ${options.server}`);
		return 3;
	}
	await mkdir(options.report, { recursive: true });
	const waitMs = options.waitMinutes * 60_000;
	const results: { suite: Suite; code: number; output: string }[] = [];
	let release: (() => Promise<void>) | null = null;
	try {
		release = await takeServerLock(
			options.server,
			`ci-tf2-tests ${options.suites.join(",")}`,
			waitMs
		);
		await pruneLogs(options.server);
		for (const suite of options.suites) {
			// Each server start needs the memory, not only the first.
			// biome-ignore lint/performance/noAwaitInLoops: one TF2 server at a time, so the suites run in turn.
			await waitForMemory(options.minFreeGb * 1024 ** 3, waitMs);
			console.log(`::group::${suite}`);
			const result = await runPluginTest(suiteArgs(suite, options));
			console.log("::endgroup::");
			console.log(
				`${suite}: ${RESULT_TEXT[result.code] ?? `exit code ${result.code}`}`
			);
			results.push({ suite, ...result });
			await writeFile(
				join(options.report, `${suite}.txt`),
				result.output,
				"utf8"
			);
			const consoleLog = join(options.server, "tf/console.log");
			if (await exists(consoleLog)) {
				await copyFile(
					consoleLog,
					join(options.report, `${suite}-console.log`)
				);
			}
		}
	} catch (error) {
		if (!(error instanceof WaitTimeout)) {
			throw error;
		}
		console.error(error.message);
		results.push({
			code: 3,
			output: `${error.message}\n`,
			suite: options.suites[results.length] ?? "unit",
		});
	} finally {
		await release?.();
		await writeSummary(results);
	}
	return Math.max(0, ...results.map((result) => result.code));
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 3;
}
