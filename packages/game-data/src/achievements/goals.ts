// The goals of every stat coin, Gravel to Australium, in one table.
//
// How they were picked: from what one merc piles up in an hour of Mann Co.
// missions (about 100 robots, 30,000 damage, 3,000 credits, 5 waves, 20
// upgrades, a few thousand rounds fired).
// - Gravel: reachable in a first week of casual play, about 5 to 10 hours.
// - Bronze: a regular's month, about 50 to 100 hours.
// - Silver: a dedicated season, a few hundred hours.
// - Australium: a real long-term goal, a year or more of steady play.
// A stat only some roles pile up (headshots, backstabs, healing, ubers,
// teleports) is judged by a merc who plays that role. A "best" stat (best
// wave, best haul) climbs with skill, not hours. Goals are in the coin's own
// unit: time played is in hours (its coin divides the seconds by 3,600). The
// coins struck before this table kept their goals, so no merc loses a coin.

import type { CatalogStatKey } from "../mvm-stats";
import type { AchievementGoals } from "./types";

export const STAT_GOALS = {
	ammoFired: [10_000, 100_000, 1_000_000, 10_000_000],
	assists: [100, 1000, 5000, 25_000],
	backstabs: [25, 250, 1000, 5000],
	bestHaul: [500, 2500, 10_000, 25_000],
	bestWave: [10, 20, 35, 50],
	bombCarriersKilled: [25, 250, 1000, 5000],
	bombResets: [5, 50, 250, 1000],
	bonusPoints: [25, 250, 1000, 5000],
	bossDamage: [50_000, 500_000, 2_500_000, 10_000_000],
	buildingsBuilt: [10, 100, 500, 2000],
	buildingsDestroyed: [10, 100, 500, 2000],
	canteensShared: [10, 100, 500, 2000],
	canteensUsed: [10, 100, 500, 2500],
	captures: [5, 50, 250, 1000],
	creditsCollected: [10_000, 100_000, 1_000_000, 5_000_000],
	critKills: [50, 500, 2500, 10_000],
	damage: [100_000, 1_000_000, 10_000_000, 50_000_000],
	damageAssist: [25_000, 250_000, 2_500_000, 10_000_000],
	damageBlocked: [50_000, 500_000, 5_000_000, 25_000_000],
	damageTaken: [50_000, 500_000, 5_000_000, 25_000_000],
	ducksEarned: [10, 100, 500, 2000],
	extractions: [1, 10, 50, 200],
	flawlessVictories: [1, 10, 50, 200],
	giantsKilled: [10, 100, 500, 2000],
	halloweenBosses: [1, 10, 50, 200],
	haulBanked: [1000, 10_000, 100_000, 500_000],
	headshots: [25, 250, 1000, 5000],
	healing: [10_000, 100_000, 1_000_000, 5_000_000],
	healingAssist: [10_000, 100_000, 1_000_000, 5_000_000],
	healingReceived: [10_000, 100_000, 1_000_000, 5_000_000],
	healthOnHit: [10_000, 100_000, 1_000_000, 5_000_000],
	markedForDeath: [25, 250, 1000, 5000],
	medicRobotsKilled: [25, 250, 1000, 5000],
	missionsCompleted: [1, 10, 50, 250],
	points: [2500, 25_000, 100_000, 500_000],
	revives: [5, 50, 250, 1000],
	robotsKilled: [100, 1000, 5000, 25_000],
	sentryBustersDestroyed: [5, 50, 200, 1000],
	sentryKills: [100, 1000, 5000, 25_000],
	shieldDamageBlocked: [10_000, 100_000, 1_000_000, 5_000_000],
	supportPoints: [25_000, 250_000, 2_500_000, 10_000_000],
	tankDamage: [50_000, 500_000, 5_000_000, 25_000_000],
	tanksDestroyed: [5, 50, 200, 1000],
	teleportsProvided: [50, 500, 2500, 10_000],
	timePlayedSeconds: [1, 10, 100, 500],
	topWaves: [5, 50, 250, 1000],
	uberchargesDeployed: [10, 100, 500, 2500],
	upgradeCredits: [10_000, 100_000, 1_000_000, 5_000_000],
	upgradesBought: [100, 1000, 5000, 20_000],
	wavesCleared: [10, 100, 500, 2500],
} as const satisfies Partial<Record<CatalogStatKey, AchievementGoals>>;

/**
 * Stats with no coin, and why. Kept here so every stat is either given goals
 * above or named here (the tests check that).
 */
export const STATS_WITHOUT_COINS: Partial<Record<CatalogStatKey, string>> = {
	buybackCredits:
		"Credits spent to come back from the dead: more is not a feat, and paying XP for it would reward dying.",
	buybacks:
		"A buyback is a death paid off: more is not a feat, and paying XP for it would reward dying.",
	deaths:
		"More deaths is not a feat, and paying XP for them would reward feeding. A one-tier joke coin does not fit the four-metal coin.",
	kills:
		"In Mann vs. Machine every kill is a robot, so it counts the same as Robots destroyed (Scrap Merchant).",
	wavesLost: "A lost wave is a loss for the whole team, never a feat to chase.",
};
