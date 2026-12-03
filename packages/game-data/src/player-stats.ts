// The career stats Renown keeps for every merc.

export type StatKey =
	| "kills"
	| "deaths"
	| "assists"
	| "damage"
	| "healing"
	| "buildingsBuilt"
	| "buildingsDestroyed"
	| "robotsKilled"
	| "giantsKilled"
	| "tanksDestroyed"
	| "sentryBustersDestroyed"
	| "creditsCollected"
	| "wavesCleared"
	| "revives"
	| "bossDamage"
	| "bombResets"
	| "headshots"
	| "backstabs"
	| "captures"
	| "damageTaken"
	| "timePlayedSeconds"
	| "bestWave"
	| "missionsCompleted"
	| "ducksEarned"
	// Extraction (Expeditions): times extracted, bonus XP taken out in total,
	// and the largest haul taken out at once.
	| "extractions"
	| "haulBanked"
	| "bestHaul"
	// Halloween bosses the merc was credited for (side objectives).
	| "halloweenBosses"
	// Invasion: bombs deployed and RED defender bots destroyed.
	| "bombsDeployed"
	| "defendersDestroyed"
	// Gauntlet (gauntlet.ts): runs played, the deepest run (waves cleared in
	// one run, a best) and perks taken.
	| "gauntletRuns"
	| "gauntletBestDepth"
	| "perksPicked";

export type PlayerStats = Readonly<Record<StatKey, number>>;

export const DEFAULT_STATS: PlayerStats = {
	assists: 0,
	backstabs: 0,
	bestHaul: 0,
	bestWave: 0,
	bombResets: 0,
	bombsDeployed: 0,
	bossDamage: 0,
	buildingsBuilt: 0,
	buildingsDestroyed: 0,
	captures: 0,
	creditsCollected: 0,
	damage: 0,
	damageTaken: 0,
	deaths: 0,
	defendersDestroyed: 0,
	ducksEarned: 0,
	extractions: 0,
	gauntletBestDepth: 0,
	gauntletRuns: 0,
	giantsKilled: 0,
	halloweenBosses: 0,
	haulBanked: 0,
	headshots: 0,
	healing: 0,
	kills: 0,
	missionsCompleted: 0,
	perksPicked: 0,
	revives: 0,
	robotsKilled: 0,
	sentryBustersDestroyed: 0,
	tanksDestroyed: 0,
	timePlayedSeconds: 0,
	wavesCleared: 0,
};
