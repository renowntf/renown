// Which run a merc row of `renown_run_sessions` is of, as MongoDB expressions
// for the run stats (run-stats.ts). The mercs of a mission share the run's id.
// In Expedition, Raid, Escort, Civilian and Defend the Fort each merc's
// session has an id of its own, and the plugin names the squad's run with it
// (#1202). A row from before it did has none and stays a run of its own.

/** The run the row is of: the squad's, when the row names it. */
export const RUN_OF_ROW = { $ifNull: ["$squadRun.runId", "$runId"] };

/**
 * The waves of the run, as far as the row tells. A merc who came late or left
 * early cleared only some of them: the squad's count has them all.
 */
export const WAVE_OF_ROW = {
	$max: [{ $ifNull: ["$wave", 0] }, { $ifNull: ["$squadRun.waves", 0] }],
};
