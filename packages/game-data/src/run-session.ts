// One finished run as the portal lists it.

import type { GameModeId } from "./modes";
import type { RunScoreboard } from "./mvm-stats";
import type { PlayerStats } from "./player-stats";

export interface RunSession {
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
