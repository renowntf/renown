// The Smissmas 2026 community bosses: their orders and sabotage bulletins,
// and the stock missions they name. Not re-exported.

import type {
	CommunityObjectiveTemplate,
	CommunitySabotageTemplate,
} from "./community-goals-definition";

export const SMISSMAS_INTERMEDIATE_MISSIONS = [
	"mvm_decoy_intermediate",
	"mvm_decoy_intermediate2",
	"mvm_coaltown_intermediate",
	"mvm_coaltown_intermediate2",
	"mvm_mannworks_intermediate",
	"mvm_mannworks_intermediate2",
	"mvm_mannhattan",
	"mvm_rottenburg",
] as const;

export const SMISSMAS_ADVANCED_MISSIONS = [
	"mvm_decoy_advanced",
	"mvm_decoy_advanced2",
	"mvm_decoy_advanced3",
	"mvm_coaltown_advanced",
	"mvm_coaltown_advanced2",
	"mvm_mannworks_advanced",
	"mvm_mannworks_ironman",
	"mvm_bigrock_advanced1",
	"mvm_bigrock_advanced2",
	"mvm_mannhattan_advanced1",
	"mvm_mannhattan_advanced2",
	"mvm_rottenburg_advanced1",
	"mvm_rottenburg_advanced2",
] as const;

export const SMISSMAS_EXPERT_MISSIONS = [
	"mvm_decoy_expert1",
	"mvm_coaltown_expert1",
	"mvm_mannworks_expert1",
] as const;

/** Orders, scaled: `goals` multiplies the counts, `stakes` the HP. */
export function smissmasOrders(
	goals: number,
	stakes: number
): CommunityObjectiveTemplate[] {
	const g = (value: number) => Math.max(1, Math.round(value * goals));
	const s = (value: number) => Math.round(value * stakes);
	return [
		{
			damageOnDone: s(20_000),
			dueAfterHours: 96,
			goal: g(25),
			healOnMiss: s(50_000),
			id: "clear-intermediate",
			missionPool: SMISSMAS_INTERMEDIATE_MISSIONS,
			stat: "missionsCompleted",
			title: "Shovel the robots out of {mission} {goal} times (mission clears)",
		},
		{
			damageOnDone: s(25_000),
			dueAfterHours: 120,
			goal: g(12),
			healOnMiss: s(50_000),
			id: "clear-advanced",
			missionPool: SMISSMAS_ADVANCED_MISSIONS,
			stat: "missionsCompleted",
			title:
				"Deck the halls of {mission} with scrap {goal} times (mission clears)",
		},
		{
			damageOnDone: s(30_000),
			dueAfterHours: 168,
			goal: g(4),
			healOnMiss: s(60_000),
			id: "clear-expert",
			missionPool: SMISSMAS_EXPERT_MISSIONS,
			stat: "missionsCompleted",
			title: "Save Smissmas at {mission} {goal} times (mission clears)",
		},
		{
			damageOnDone: s(15_000),
			dueAfterHours: 120,
			goal: g(400_000),
			healOnMiss: s(40_000),
			id: "deliver-presents",
			stat: "creditsCollected",
			title: "Take back {goal} presents (credits picked up)",
		},
		{
			damageOnDone: s(15_000),
			dueAfterHours: 120,
			goal: g(60),
			healOnMiss: s(40_000),
			id: "tank-hunt",
			stat: "tanksDestroyed",
			title: "Derail {goal} coal trains (Tanks destroyed)",
		},
		{
			damageOnDone: s(15_000),
			dueAfterHours: 120,
			goal: g(120),
			healOnMiss: s(40_000),
			id: "buster-duty",
			stat: "sentryBustersDestroyed",
			title: "Defuse {goal} Sentry Busters before they reach the tree",
		},
		{
			damageOnDone: s(15_000),
			dueAfterHours: 144,
			goal: g(250),
			healOnMiss: s(40_000),
			id: "bomb-resets",
			stat: "bombResets",
			title: "Send the bomb back up the chimney {goal} times",
		},
		{
			damageOnDone: s(15_000),
			dueAfterHours: 144,
			goal: g(500),
			healOnMiss: s(40_000),
			id: "revives",
			stat: "revives",
			title: "Thaw out {goal} teammates (revives)",
		},
		{
			damageOnDone: s(20_000),
			dueAfterHours: 144,
			goal: g(600),
			healOnMiss: s(45_000),
			id: "giant-slaying",
			stat: "giantsKilled",
			title: "Chop down {goal} giants like Smissmas trees (giants destroyed)",
		},
		{
			damageOnDone: s(10_000),
			dueAfterHours: 168,
			goal: g(400),
			healOnMiss: s(30_000),
			id: "roll-call",
			stat: "dutyPunches",
			title: "Punch in for the Smissmas shift {goal} times (daily duty)",
		},
	];
}

/** Sabotage bulletins, scaled: `goals` multiplies the counts. */
export function smissmasSabotage(goals: number): CommunitySabotageTemplate[] {
	const g = (value: number) => Math.max(1, Math.round(value * goals));
	return [
		{
			bulletin:
				"Gray Mann's elves are on overtime. Repairs run double until Friday unless the community clears {goal} Expedition waves.",
			damageOnDone: 10_000,
			dueAfterHours: 72,
			goal: g(40),
			healOnMiss: 0,
			id: "elf-overtime",
			opensAfterHours: 24,
			regenMultiplier: 2,
			scope: "expeditions",
			stat: "wavesCleared",
			title: "Send the elves home: clear {goal} Expedition waves",
		},
		{
			bulletin:
				"A coal train is headed for the workshop. Repairs run triple until it is stopped: derail {goal} Tanks by Saturday.",
			damageOnDone: 10_000,
			dueAfterHours: 96,
			goal: g(25),
			healOnMiss: 0,
			id: "coal-train",
			opensAfterHours: 48,
			regenMultiplier: 3,
			stat: "tanksDestroyed",
			title: "Derail {goal} coal trains (Tanks destroyed)",
		},
		{
			bulletin:
				"Somebody left the workshop door open and the elves are stealing spare parts. Repairs run double until the community clears {mission} {goal} times.",
			damageOnDone: 12_000,
			dueAfterHours: 120,
			goal: g(8),
			healOnMiss: 0,
			id: "open-door",
			missionPool: SMISSMAS_INTERMEDIATE_MISSIONS,
			opensAfterHours: 36,
			regenMultiplier: 2,
			stat: "missionsCompleted",
			title: "Shut the workshop door: clear {mission} {goal} times",
		},
	];
}
