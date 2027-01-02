// One finished run as the portal lists it.

import type { AotSide } from "./aot-routes";
import type { RunCanteens } from "./canteens";
import type { GameModeId } from "./modes";
import type { RunScoreboard } from "./mvm-stats";
import type { PlayerStats } from "./player-stats";
import type { RunAfk } from "./run-afk";

export interface RunSession {
	/** The merc's AFK time in the run (run-afk.ts); older runs have none. */
	afk?: RunAfk | null;
	/** The side of the AOT mission as the game server reported it; null or
	 * missing on an MvM map or from an older server (aot-mission-side.ts). */
	aotSide?: AotSide | null;
	/** The merc's canteens by kind (canteens.ts); older runs have none, only
	 * the totals of their scoreboard. */
	canteens?: RunCanteens;
	completed: boolean;
	displayName: string;
	ducksEarned: number;
	durationSeconds: number;
	id: string;
	mapId: string;
	mission: string;
	mode: GameModeId;
	/** The merc's scoreboard for this run (mvm-stats.ts); older runs have none. */
	scoreboard?: RunScoreboard;
	serverLabel: string;
	/** The squad cleared the mission, whether or not it counts as a clear of
	 * this merc (`completed`): one who joined late has no clear. Only on the
	 * merc's own report. */
	squadCompleted?: boolean;
	stars: number;
	stats?: PlayerStats;
	wave: number;
	waveStars: readonly number[];
	/** The wave `waveStars` starts at, when it is not wave 1. */
	waveStarsFrom?: number;
}

export const DEFAULT_RUNS: readonly RunSession[] = [];
