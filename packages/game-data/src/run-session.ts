// One finished run as the portal lists it.

import type { AotSide } from "./aot-routes";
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
	stars: number;
	stats?: PlayerStats;
	wave: number;
	waveStars: readonly number[];
}

export const DEFAULT_RUNS: readonly RunSession[] = [];
