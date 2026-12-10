// MvM stats' part of the plugin test's fixtures (plugin-test-fixtures.ts):
// game-data's MVM_STAT_KEYS by place, which the plugin's RenownMvmStat enum
// mirrors, and the RUN_STAT_KEYS a run's scoreboard may carry, for
// scripting/renown/mvm_stats_tests.inc to check against.

import { MVM_STAT_KEYS, RUN_STAT_KEYS } from "../packages/game-data/src/index";

export function mvmStatFixtureLines(
	kvString: (value: string) => string
): string[] {
	const lines = ['\t"mvm_stat_keys"', "\t{"];
	MVM_STAT_KEYS.forEach((key, index) => {
		lines.push(`\t\t"${index}"\t${kvString(key)}`);
	});
	lines.push("\t}", '\t"run_stat_keys"', "\t{");
	RUN_STAT_KEYS.forEach((key, index) => {
		lines.push(`\t\t"${index}"\t${kvString(key)}`);
	});
	lines.push("\t}");
	return lines;
}
