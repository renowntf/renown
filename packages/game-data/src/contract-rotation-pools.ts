// The contracts the rotation draws from: the daily and weekly templates, and
// the stock missions and maps an order can name.

import type { ContractRotationTemplate } from "./contract-rotation";
import { MVM_MISSIONS, type MvmMissionDefinition } from "./mvm-missions";

export const CONTRACT_ROTATION_DAILY_POOL: readonly ContractRotationTemplate[] =
	[
		{
			describe: (goal, place) => `Collect ${goal} credits on ${place}.`,
			goals: [1200, 1800, 2400],
			key: "credits",
			scope: "map",
			statKey: "creditsCollected",
			title: "Payroll run",
			xp: 600,
		},
		{
			describe: (goal) => `Destroy ${goal} robots on any Renown server.`,
			goals: [80, 120, 150],
			key: "robots",
			scope: "any",
			statKey: "robotsKilled",
			title: "Scrap the line",
			xp: 500,
		},
		{
			describe: (goal) => `Destroy ${goal} giant robots.`,
			goals: [3, 5, 8],
			key: "giants",
			scope: "any",
			statKey: "giantsKilled",
			title: "Giant problem",
			xp: 650,
		},
		{
			describe: (goal, place) =>
				goal === "1"
					? `Help destroy a tank on ${place}.`
					: `Help destroy ${goal} tanks on ${place}.`,
			goals: [1, 2],
			key: "tanks",
			scope: "map",
			statKey: "tanksDestroyed",
			title: "Tank buster",
			xp: 700,
		},
		{
			describe: (goal) => `Destroy ${goal} Sentry Busters before they go off.`,
			goals: [2, 3],
			key: "busters",
			scope: "any",
			statKey: "sentryBustersDestroyed",
			title: "Buster duty",
			xp: 600,
		},
		{
			describe: (goal) => `Reset the bomb ${goal} times.`,
			goals: [2, 4],
			key: "resets",
			scope: "any",
			statKey: "bombResets",
			title: "Hold the line",
			xp: 600,
		},
		{
			describe: (goal, place) => `Clear ${goal} waves of ${place}.`,
			goals: [3, 4, 5],
			key: "waves",
			scope: "mission",
			statKey: "wavesCleared",
			title: "Wave after wave",
			xp: 700,
		},
		{
			describe: (goal) => `Revive ${goal} teammates.`,
			goals: [3, 5],
			key: "revives",
			scope: "any",
			statKey: "revives",
			title: "Second wind",
			xp: 550,
		},
		{
			describe: (goal) => `Heal ${goal} health.`,
			goals: [5000, 8000],
			key: "healing",
			scope: "any",
			statKey: "healing",
			title: "Field dressing",
			xp: 550,
		},
		{
			describe: (goal) => `Earn ${goal} assists.`,
			goals: [20, 30],
			key: "assists",
			scope: "any",
			statKey: "assists",
			title: "Lend a hand",
			xp: 500,
		},
		{
			describe: (goal, place) => `Deal ${goal} damage on ${place}.`,
			goals: [40_000, 60_000],
			key: "damage",
			scope: "map",
			statKey: "damage",
			title: "Heavy hitter",
			xp: 600,
		},
		{
			describe: (_goal, place) => `Complete ${place}.`,
			goals: [1],
			key: "mission",
			scope: "mission",
			statKey: "missionsCompleted",
			title: "Finish the job",
			xp: 900,
		},
	];

export const CONTRACT_ROTATION_WEEKLY_POOL: readonly ContractRotationTemplate[] =
	[
		{
			describe: (goal) => `Complete ${goal} missions on any map.`,
			goals: [3, 4],
			key: "missions",
			scope: "any",
			statKey: "missionsCompleted",
			title: "Mission tour",
			xp: 3500,
		},
		{
			describe: (goal) => `Clear ${goal} waves.`,
			goals: [25, 30],
			key: "waves",
			scope: "any",
			statKey: "wavesCleared",
			title: "Long shift",
			xp: 3000,
		},
		{
			describe: (goal) => `Help destroy ${goal} tanks.`,
			goals: [6, 8],
			key: "tanks",
			scope: "any",
			statKey: "tanksDestroyed",
			title: "Tank yard",
			xp: 3000,
		},
		{
			describe: (goal) => `Destroy ${goal} giant robots.`,
			goals: [25, 30],
			key: "giants",
			scope: "any",
			statKey: "giantsKilled",
			title: "Giant hunt",
			xp: 3000,
		},
		{
			describe: (goal, place) => `Collect ${goal} credits on ${place}.`,
			goals: [12_000, 15_000],
			key: "credits",
			scope: "map",
			statKey: "creditsCollected",
			title: "Bankroll",
			xp: 2500,
		},
		{
			describe: (goal) => `Destroy ${goal} robots.`,
			goals: [800, 1000],
			key: "robots",
			scope: "any",
			statKey: "robotsKilled",
			title: "Scrapyard",
			xp: 2500,
		},
		{
			describe: (_goal, place) => `Complete ${place} with your squad.`,
			goals: [1],
			key: "operation",
			scope: "mission",
			statKey: "missionsCompleted",
			title: "Operation",
			xp: 4000,
		},
		{
			describe: (goal) => `Destroy ${goal} Sentry Busters.`,
			goals: [10, 12],
			key: "busters",
			scope: "any",
			statKey: "sentryBustersDestroyed",
			title: "Buster sweep",
			xp: 2500,
		},
		{
			describe: (goal) => `Reset the bomb ${goal} times.`,
			goals: [12, 15],
			key: "resets",
			scope: "any",
			statKey: "bombResets",
			title: "Bomb squad",
			xp: 2500,
		},
		{
			describe: (goal) => `Revive ${goal} teammates.`,
			goals: [15, 20],
			key: "revives",
			scope: "any",
			statKey: "revives",
			title: "Medic! Medic!",
			xp: 2500,
		},
	];

/** Stock missions a squad can clear in an evening: no Expert, no
 *  Halloween nightmare. */
export const CONTRACT_ROTATION_MISSIONS: readonly MvmMissionDefinition[] =
	MVM_MISSIONS.filter((mission) =>
		["normal", "intermediate", "advanced"].includes(mission.difficulty)
	);

/** The maps of those missions, in catalog order. */
export const CONTRACT_ROTATION_MAP_IDS: readonly string[] = [
	...new Set(CONTRACT_ROTATION_MISSIONS.map((mission) => mission.mapId)),
];

/** Map names as the site's map list shows them (MAPS in index.ts). */
const MAP_LABELS: Readonly<Record<string, string>> = {
	mvm_bigrock: "Bigrock",
	mvm_coaltown: "Coaltown",
	mvm_decoy: "Decoy",
	mvm_mannhattan: "Mannhattan",
	mvm_mannworks: "Mannworks",
	mvm_rottenburg: "Rottenburg",
};

/** A map's name as the site shows it, or its id when it has none. */
export function rotationMapLabel(mapId: string): string {
	return MAP_LABELS[mapId] ?? mapId;
}
