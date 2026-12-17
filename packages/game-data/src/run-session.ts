// One finished run as the portal lists it.

import type { AotSide } from "./aot-routes";
import type { GameModeId } from "./modes";
import type { RunScoreboard } from "./mvm-stats";
import type { PlayerStats } from "./player-stats";

export interface RunSession {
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
	serverLabel: string;
	stars: number;
	/** The merc's scoreboard for this run (mvm-stats.ts); older runs have none. */
	scoreboard?: RunScoreboard;
	stats?: PlayerStats;
	wave: number;
	waveStars: readonly number[];
}

export const DEFAULT_RUNS: readonly RunSession[] = [];
