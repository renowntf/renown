// The season board and the weapon mastery contracts of Season 0.

import type {
	ContractReward,
	MasteryContractDefinition,
	SeasonContractDefinition,
} from "./contract-types";

const SEASON_REWARD = (badge: string, title = ""): ContractReward => ({
	badge,
	bonusXp: 0,
	cosmetic: "season-0-cosmetic",
	title,
});
export const SEASON_CONTRACTS: readonly SeasonContractDefinition[] = (
	[
		[
			"season-kill-feed",
			"Keep the feed moving",
			"robotsKilled",
			250,
			"Killfeed regular",
		],
		[
			"season-big-targets",
			"Big target energy",
			"giantsKilled",
			18,
			"Giant slayer",
		],
		["season-tank-buster", "Tank division", "tanksDestroyed", 6, "Tank buster"],
		[
			"season-sentry-cleanup",
			"No more nests",
			"buildingsDestroyed",
			20,
			"Nest breaker",
		],
		[
			"season-buster-duty",
			"Buster duty",
			"sentryBustersDestroyed",
			12,
			"Buster control",
		],
		[
			"season-hatch-guardian",
			"Hatch guardian",
			"bombResets",
			15,
			"Hatch guardian",
		],
		["season-field-medic", "Field medic", "healing", 100_000, "Field medic"],
		["season-heavy-hitter", "Heavy hitter", "damage", 500_000, "Heavy hitter"],
		[
			"season-boss-breaker",
			"Break the boss",
			"bossDamage",
			80_000,
			"Boss breaker",
		],
		[
			"season-precision",
			"Clean sightlines",
			"headshots",
			75,
			"Clean sightlines",
		],
		[
			"season-backstab-bulletin",
			"Backstab bulletin",
			"backstabs",
			30,
			"Backstab bulletin",
		],
		["season-revival-line", "Hold the line", "revives", 24, "Hold the line"],
		[
			"season-credit-runner",
			"Credit runner",
			"creditsCollected",
			5000,
			"Credit runner",
		],
		["season-assist-count", "Team player", "assists", 200, "Team player"],
		["season-rough-day", "Take the hit", "damageTaken", 100_000, "Rough day"],
		[
			"season-engineer-shift",
			"Engineer shift",
			"buildingsBuilt",
			60,
			"Engineer shift",
		],
		["season-wave-sweep", "Wave sweep", "wavesCleared", 40, "Wave sweep"],
		[
			"season-final-score",
			"Finish the season",
			"missionsCompleted",
			10,
			"Season finisher",
		],
	] as const
).map(([id, title, statKey, goal, badge], index) => ({
	badge,
	cadence: "season" as const,
	description: `Complete the ${title.toLowerCase()} objective during Season 0.`,
	goal,
	id,
	mapId: "any",
	mode: index % 4 === 0 ? ("expedition" as const) : ("rift" as const),
	progress: Math.floor(goal * 0.42),
	reward: SEASON_REWARD(badge),
	season: "season-0",
	statKey,
	title,
})) as readonly SeasonContractDefinition[];

export const MASTERY_CONTRACTS: readonly MasteryContractDefinition[] = (
	[
		["Scout", "Scattergun", "damage", 50_000],
		["Soldier", "Rocket Launcher", "kills", 120],
		["Pyro", "Flamethrower", "damage", 75_000],
		["Demoman", "Stickybomb Launcher", "kills", 100],
		["Heavy", "Minigun", "damage", 100_000],
		["Engineer", "Rescue Ranger", "buildingsBuilt", 30],
		["Medic", "Medi Gun", "healing", 75_000],
		["Sniper", "Sniper Rifle", "headshots", 40],
		["Spy", "Knife", "backstabs", 20],
		["Scout", "Force-A-Nature", "kills", 80],
		["Soldier", "Buff Banner", "assists", 60],
		["Pyro", "Powerjack", "kills", 45],
	] as const
).map(([className, weaponName, statKey, goal], index) => ({
	badge: `${className} specialist`,
	bonusXp: 1500 + (index > 8 ? 700 : 0),
	cadence: "season" as const,
	className,
	description: `Earn ${goal.toLocaleString()} ${statKey} with the ${weaponName}.`,
	goal,
	id: `mastery-${className.toLowerCase()}-${weaponName.toLowerCase().replaceAll(" ", "-")}`,
	mapId: "any",
	masteryLevel: index > 8 ? 2 : 1,
	mode: index % 2 === 0 ? ("rift" as const) : ("expedition" as const),
	progress: Math.floor(goal * 0.58),
	reward: SEASON_REWARD(`${className} specialist`),
	season: "season-0",
	statKey,
	title: `${weaponName} mastery`,
	weaponName,
})) as readonly MasteryContractDefinition[];
