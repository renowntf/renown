// The AOT self-test's side of tools/plugin-test.ts: the default entries and
// the report of a run (tests/renown_aot_selftest.sp prints "[AOT TEST]" lines).

import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import { exists } from "./plugin-test-server";

/**
 * The self-test's default entries: a whole Mission, six Expedition waves
 * (extraction, escort, a Halloween boss), a Gauntlet (six waves of perk
 * picks, then wipes until the Spare Parts run out), a Mission wave with
 * modifiers, a Mission the queue started (own F4, a party with a late third, a
 * no-show) with every robot dropping its head, and every AOT map with all its
 * waves. A real MvM map's static checks run first as a baseline
 * (aot_selftest_control).
 */
export const DEFAULT_SELFTEST = [
	"mvm_decoy@rift",
	"mvm_decoy@rift+queue+heads#3",
	"mvm_decoy@expedition#6",
	"mvm_decoy@expedition+gauntlet#6",
	"mvm_decoy@rift+low_gravity+glass_cannon+double_xp#1",
	"ctf_2fort",
	"cp_badlands",
	"cp_foundry",
	"koth_viaduct",
	"pl_upward",
].join(",");
export const SELFTEST_TAG = "[AOT TEST]";

/** The size of each SourceMod error log (logs/errors_*.log) before a run. */
export async function errorLogSizesNow(sourcemod: string): Promise<Map<string, number>> {
	const sizes = new Map<string, number>();
	const logs = join(sourcemod, "logs");
	if (!(await exists(logs))) {
		return sizes;
	}
	for (const name of await readdir(logs)) {
		if (/^errors_\d+\.log$/.test(name)) {
			sizes.set(name, (await stat(join(logs, name))).size);
		}
	}
	return sizes;
}

/**
 * What Renown and the self-test wrote to SourceMod's error log during the
 * run: an event that could not be hooked, a file that could not be read.
 * Each line once, without its time.
 */
export async function newErrorLogLines(sourcemod: string, before: Map<string, number>): Promise<string[]> {
	const found = new Set<string>();
	const logs = join(sourcemod, "logs");
	if (!(await exists(logs))) {
		return [];
	}
	for (const name of await readdir(logs)) {
		if (!/^errors_\d+\.log$/.test(name)) {
			continue;
		}
		const bytes = await readFile(join(logs, name));
		const added = bytes.subarray(before.get(name) ?? 0).toString("utf8");
		for (const line of added.split(/\r?\n/)) {
			if (/\[(renown|aot|renown_aot_selftest)\.smx\]/.test(line)) {
				found.add(line.replace(/^L \d\d\/\d\d\/\d{4} - \d\d:\d\d:\d\d: /, ""));
			}
		}
	}
	return [...found];
}

/**
 * Prints the self-test's result: every FAIL and WARN line, the summary, any
 * SourceMod exception from Renown or the self-test during the run, and what
 * they wrote to SourceMod's error log.
 */
export function reportSelfTest(log: string, ending: "quit" | "timeout", timeoutSeconds: number, errorLog: readonly string[]): number {
	const lines = log.split(/\r?\n/);
	const start = lines.findIndex((line) => line.includes(`${SELFTEST_TAG} suite started`));
	const run = start === -1 ? [] : lines.slice(start);
	const tagged = run.filter((line) => line.startsWith(SELFTEST_TAG));
	const fails = tagged.filter((line) => line.startsWith(`${SELFTEST_TAG} FAIL`));
	const warns = tagged.filter((line) => line.startsWith(`${SELFTEST_TAG} WARN`));
	const passes = tagged.filter((line) => line.startsWith(`${SELFTEST_TAG} PASS`));
	const notes = tagged.filter((line) => line.includes("Renown notes:") || line.includes("Renown ended the run"));
	// One line per map. The plugin's own summary covers one server start
	// only, and a crash starts the server again.
	const summary = tagged.filter((line) => line.includes(" map done: ") && !line.includes("(baseline)"));
	const finished = tagged.at(-1)?.includes("suite finished") ?? false;
	// SourceMod errors: the exception line and the two after it name the plugin
	// and the function.
	const errors: string[] = [];
	run.forEach((line, index) => {
		if (line.includes("Exception reported")) {
			errors.push(line, ...run.slice(index + 1, index + 4).filter((next) => next.includes("[SM]")));
		}
	});

	for (const line of fails) {
		console.log(line);
	}
	for (const line of warns) {
		console.log(line);
	}
	for (const line of notes) {
		console.log(line);
	}
	for (const line of errors) {
		console.log(line);
	}
	for (const line of errorLog) {
		console.log(`error log: ${line}`);
	}
	for (const line of summary) {
		console.log(line);
	}
	// What the run measured, such as the cost of contracts in each wave.
	for (const line of run.filter((next) => next.includes("[RENOWN TEST] BENCH"))) {
		console.log(line);
	}
	console.log(`${passes.length} checks passed, ${fails.length} failed, ${warns.length} warnings, ${errors.filter((line) => line.includes("Exception reported")).length} plugin errors`);
	if (!finished) {
		console.log(
			ending === "timeout"
				? `the self-test did not finish within ${Math.round(timeoutSeconds / 60)} min`
				: "the self-test did not finish"
		);
		console.log(start === -1 ? "it never started. Last console lines:" : "Last console lines:");
		for (const line of lines.slice(-40)) {
			console.log(`  ${line}`);
		}
		return 2;
	}
	return fails.length === 0 && errors.length === 0 ? 0 : 1;
}
