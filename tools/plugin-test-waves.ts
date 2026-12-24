// How long each wave of the AOT missions takes to send all its robots, for the
// self-test's stuck-wave limit (tests/renown_selftest_wavelimit.inc). AOT picks
// a map's mission at random, and the plugin's own table (wave-pars.ts) has the
// MvM missions only, so the self-test took every AOT wave as stuck after 300 s
// (#331). plugin-test.ts writes this from the popfiles it installs, so a new
// AOT pin brings its missions along.

import { readFileSync } from "node:fs";

import type { AotFile } from "./aot-files";
import { lower, type PopReader } from "./popfile-kv";
import { LONGEST, missionPlans } from "./wave-schedule";

/** The file under addons/sourcemod/data that the self-test reads. */
export const WAVE_SCHEDULES = "renown_test_wave_schedules.cfg";

const POPFILE = /^scripts\/population\/([^/]+)\.pop$/i;

/**
 * KeyValues: per mission, the schedule of each wave in seconds, by wave
 * number from 1. A #base file AOT does not ship (TF2 has it) only adds robot
 * templates, so it counts as empty. A schedule cut at LONGEST is left out: the
 * test would wait an hour for that wave.
 */
export function waveSchedulesText(files: readonly AotFile[]): string {
	const paths = new Map<string, string>();
	for (const { from, to } of files) {
		const name = POPFILE.exec(to)?.[1];
		if (name) {
			paths.set(`${lower(name)}.pop`, from);
		}
	}
	const read: PopReader = (file) => {
		const path = paths.get(lower(file));
		return path ? readFileSync(path, "utf8") : "";
	};
	const lines = ['"WaveSchedules"', "{"];
	for (const file of [...paths.keys()].sort()) {
		const plans = missionPlans(read, file);
		if (plans.length === 0) {
			continue;
		}
		const waves = plans.flatMap(({ schedule }, i) =>
			schedule < LONGEST ? [`"${i + 1}" "${schedule}"`] : []
		);
		lines.push(`\t"${file.slice(0, -4)}" { ${waves.join(" ")} }`);
	}
	lines.push("}", "");
	return lines.join("\n");
}
