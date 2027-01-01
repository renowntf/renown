// The speed measurement of tools/plugin-test.ts --live speed
// (tests/renown_speed.sp): its builds, and the profiler's lines in its output.

/** The measured plugin is the live code, without the test build's extra lines. */
export const SPEED_DEFINES: readonly string[] = ["RENOWN_SPEED_TEST=1"];
/** The plugin that plays the stand-ins and measures. */
export const SPEED_DRIVER = "tests/renown_speed.sp";
/** Four rounds of two to three minutes, and the map's own start. */
export const SPEED_SECONDS = 1200;
/** Of each of the profiler's lists, the lines that are not a plugin's. */
const OTHER_LINES = 25;

/**
 * What SourceMod's profiler wrote after each stage: for each of its lists
 * sorted by time, every plugin callback and the first of the game's own scopes.
 */
export function profileLines(log: string): string[] {
	const shown: string[] = [];
	let inProfile = false;
	let inList = false;
	let others = 0;
	for (const line of log.split(/\r?\n/)) {
		if (line.includes("speed live: PROFILE")) {
			inProfile = !line.includes("PROFILE end");
			inList = false;
			shown.push(line);
			continue;
		}
		if (!inProfile || line.trim() === "") {
			continue;
		}
		if (/sorted by/i.test(line)) {
			inList = /sorted by time/i.test(line);
			others = 0;
		}
		if (!inList) {
			continue;
		}
		if (!line.includes(".smx::")) {
			others += 1;
			if (others > OTHER_LINES) {
				continue;
			}
		}
		shown.push(line.trimEnd());
	}
	return shown;
}

/** The plugins' errors during the measurement, each once: they cost time too. */
export function exceptionLines(log: string): string[] {
	const lines = log
		.split(/\r?\n/)
		.filter((line) => /\[SM\] (Exception reported|Blaming|\s*\[\d+\])/.test(line))
		.map((line) => line.replace(/^L [\d/]+ - [\d:]+: /, ""));
	return [...new Set(lines)].slice(0, 40);
}
