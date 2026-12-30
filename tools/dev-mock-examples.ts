// The example mercs of the mock API (see dev-mock-api.ts): their names, the
// class a name stands for, and the signed-in example merc's own record.
// EXAMPLE DATA ONLY.

import type {
	PortalPersonal,
	TfClassId,
} from "../packages/game-data/src/index";
import {
	DEFAULT_PROFILE,
	DEFAULT_PROGRESSION,
	DEFAULT_STATS,
	LAUNCH_UPDATE,
} from "../packages/game-data/src/index";
import { DAY } from "./dev-mock/time";

/** The signed-in example merc (MOCK_SIGNED_IN=1). */
export const EXAMPLE_MERC = {
	displayName: "Example Merc",
	steamId: "76561198000000001",
} as const;

export const EXAMPLE_NAMES = [
	"Example Heavy",
	"Example Medic",
	"Example Engie",
	"Example Scout",
	"Example Demo",
	"Example Pyro",
	"Example Sniper",
	"Example Spy",
];

/** The class an example name stands for ("Example Heavy" is a Heavy). */
export function exampleClassOf(displayName: string): TfClassId {
	const name = displayName.toLowerCase();
	const match = (
		[
			["heavy", "heavy"],
			["medic", "medic"],
			["engie", "engineer"],
			["scout", "scout"],
			["demo", "demoman"],
			["pyro", "pyro"],
			["sniper", "sniper"],
			["spy", "spy"],
		] as const
	).find(([word]) => name.includes(word));
	return match?.[1] ?? "soldier";
}

/** Example Steam ids for every leaderboard row and classes for the top 3,
 * so the podium stands real mercs (example data). */
export function podiumMerc(index: number, displayName: string) {
	return {
		...(index < 3 ? { classId: exampleClassOf(displayName) } : {}),
		steamId: `7656119800000${String(1001 + index)}`,
	};
}

/** Example class and charged robot mastery: a Pyro Master, the rest on the
 * way. */
export const EXAMPLE_CLASS_MASTERY = {
	chaos: { progress: 2, rank: 1 },
	demoman: { progress: 140, rank: 1 },
	engineer: { progress: 4, rank: 3 },
	heavy: { progress: 7, rank: 4 },
	medic: { progress: 9, rank: 1 },
	megacharged: { progress: 11, rank: 1 },
	overcharged: { progress: 118, rank: 2 },
	pyro: { progress: 0, rank: 5 },
	scout: { progress: 61, rank: 0 },
	soldier: { progress: 212, rank: 1 },
};

/** The catalog maps the example merc made (dev-mock-creators.ts). */
export const EXAMPLE_MADE_MAPS: readonly string[] =
	process.env.MOCK_CREATOR === "none"
		? []
		: ["mvm_coastrock_rc3"];

/** The signed-in example merc's stats, profile and progression. */
export function personal(): PortalPersonal {
	return {
		defaultStats: {
			...DEFAULT_STATS,
			// Example numbers, so the achievement coins show every metal.
			assists: 1210,
			bestWave: 23,
			bombResets: 64,
			bossDamage: 640_000,
			buildingsDestroyed: 38,
			creditsCollected: 184_250,
			damage: 2_418_300,
			damageTaken: 812_000,
			giantsKilled: 520,
			headshots: 9,
			healing: 41_500,
			kills: 5120,
			missionsCompleted: 17,
			revives: 51,
			robotsKilled: 4890,
			sentryBustersDestroyed: 1040,
			tanksDestroyed: 47,
			timePlayedSeconds: 162_000,
			wavesCleared: 212,
		},
		profile: {
			...DEFAULT_PROFILE,
			badges: [`${LAUNCH_UPDATE.shortName} recruit`],
			displayName: EXAMPLE_MERC.displayName,
			madeMaps: EXAMPLE_MADE_MAPS,
			online: false,
			ownedSpellItems: ["spell-fireball"],
			// Example: two years and a bit with Renown, for the Two Year Club.
			serviceSince: new Date(Date.now() - (2 * 365 + 40) * DAY).toISOString(),

			spellTokens: ["fireball", "bats"],
			tokens: {
				// Example: a few of every tier, so the Book shows each one.
				"class:commando:medic": 1,
				"class:commando:soldier": 2,
				"class:elite:pyro": 1,
				"class:elite:soldier": 1,
				"class:freelance:heavy": 7,
				"class:freelance:soldier": 12,
				"class:mercenary:soldier": 4,
				"class:mercenary:spy": 2,
				"weapon:elite:melee": 1,
				"weapon:freelance:primary": 20,
				"weapon:mercenary:primary": 1,
			},
		},
		progression: {
			...DEFAULT_PROGRESSION,
			bestWave: 23,
			careerLevel: 32,
			careerXp: 26_900,
			careerXpForLevel: 26_250,
			careerXpToNext: 27_500,
			missionsCompleted: 17,
			seasonLevel: 18,
			seasonPassLevel: 18,
			seasonXp: 13_100,
			seasonXpForLevel: 12_750,
			seasonXpToNext: 13_500,
		},
	};
}
