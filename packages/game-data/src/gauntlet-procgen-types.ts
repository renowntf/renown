// The shapes the Gauntlet's mission generator works with: what a stock MvM
// map allows (gauntlet-map-routes.generated.ts) and the mission it draws
// (gauntlet-procgen.ts).

/** A map entity input a popfile fires: `Target` and `Action`. */
export interface GauntletOutput {
	action: string;
	target: string;
}

/** A spawn or tank path, with how many stock WaveSpawns use it. */
export interface GauntletRouteUse {
	name: string;
	uses: number;
}

/** What a stock MvM map's own missions use, read from TF2's popfiles. */
export interface GauntletMapRoutes {
	busterSpots: readonly string[];
	engineerSpots: readonly string[];
	map: string;
	/** WaveSchedule settings of the map's first stock mission. */
	settings: readonly (readonly [string, string])[];
	sniperSpots: readonly string[];
	spawns: readonly GauntletRouteUse[];
	spySpots: readonly string[];
	tankBombDropped: GauntletOutput | null;
	tankKilled: GauntletOutput | null;
	tankPaths: readonly GauntletRouteUse[];
	waveOutputs: {
		done?: GauntletOutput;
		init?: GauntletOutput;
		start?: GauntletOutput;
	};
}

/** A robot template of robot_standard.pop or robot_giant.pop. */
export interface GauntletTemplate {
	/** Has UseBossHealthBar: a boss robot. */
	boss: boolean;
	className: string;
	/** Has MiniBoss: a giant. */
	giant: boolean;
	health: number;
	icon: string;
	name: string;
}

/** 0 normal, 1 intermediate, 2 advanced, 3 expert. */
export type GauntletTier = 0 | 1 | 2 | 3;

export type GauntletRobotKind = "common" | "giant" | "boss";

/** One WaveSpawn: a group of robots, or tanks. */
export interface GauntletSpawnSpec {
	/** Budget points the whole group costs. */
	cost: number;
	count: number;
	/** Credits the group drops. */
	currency: number;
	/** A boss's health, scaled to the squad, or each tank's. */
	health?: number;
	kind: GauntletRobotKind | "tank";
	maxActive: number;
	name: string;
	/** A plain robot's skill. */
	skill?: string;
	spawnCount: number;
	/** A tank's starting path_track node and speed. */
	tank?: { path: string; speed: number };
	/** The template, "@Class" for a plain robot, or "Tank". */
	template: string;
	waitBeforeStarting: number;
	waitBetweenSpawns: number;
	/** The group this one waits for, all dead, before it starts. */
	waitForAllDead?: string;
	/** The spawn point; empty for tanks, which start on their path. */
	where: string;
}

export type GauntletSupportObjective =
	| "DestroySentries"
	| "Sniper"
	| "Spy"
	| "Engineer";

/** A Mission block: robots that come back all run long. */
export interface GauntletSupportSpec {
	beginAtWave: number;
	cooldown: number;
	desiredCount: number;
	initialCooldown: number;
	objective: GauntletSupportObjective;
	template: string;
	where: readonly string[];
}

export interface GauntletWaveSpec {
	/** Budget points the wave may spend on robots. */
	budget: number;
	/** Credits the wave drops: never below the tier's minimum. */
	currency: number;
	/** A Halloween boss joins this wave (the plugin brings it). */
	halloweenBoss: boolean;
	spawns: readonly GauntletSpawnSpec[];
	wave: number;
}

export interface GauntletMission {
	/** The seed, 8 characters. */
	code: string;
	map: string;
	mercs: number;
	routes: GauntletMapRoutes;
	startingCurrency: number;
	support: readonly GauntletSupportSpec[];
	tier: GauntletTier;
	version: number;
	waves: readonly GauntletWaveSpec[];
}
