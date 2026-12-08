// The season board and the weapon mastery contracts, and the rows game
// servers count them with.
//
// The site shows SEASON_CONTRACTS on the Contracts tab (as Admin's
// seasonContracts) and reads their progress by id; game servers get
// SEASON_SERVER_CONTRACTS and MASTERY_SERVER_CONTRACTS, the same ids with the
// event each one counts (contract-stat-events.ts), through the always-tracked
// list (server-contracts.ts).
//
// - Mode: a game server counts these in every mode ("any"). The site's
//   contract shape has no "any"; it reads "any" as "rift"
//   (normalizeAdminContract), so the site rows say "rift" and no screen reads
//   a season contract's mode.
// - Season: the season key the launch update's contracts carry
//   (LAUNCH_UPDATE.seasonKey). The board stays from season to season; what a
//   contract pays is paid once per season in force (contract-payout-store.ts
//   in the API), never by this key.
// - Rewards: the season board pays its medal (the badge, earned on the
//   showcase from Admin's season contracts) and season contract metal; a
//   weapon mastery contract pays its bonus XP and metal. No cosmetic.

import {
	type ContractEventFields,
	requiredStatKeyEvent,
	statContractServerRow,
} from "./contract-stat-events";
import type {
	AdminContractDefinition,
	MasteryContractDefinition,
	SeasonContractDefinition,
} from "./contract-types";
import { emptyContractReward } from "./contract-types";
import { LAUNCH_UPDATE } from "./launch-update";
import type { StatKey } from "./player-stats";

const SEASON_KEY = LAUNCH_UPDATE.seasonKey;

/** "250" as the site writes it: "1,000" for a thousand. */
const count = (goal: number) => goal.toLocaleString("en-US");

/** The game server's fields for a stat key; every row here has one. */
function countedBy(
	statKey: StatKey,
	filters: Readonly<Record<string, string>> = {}
): ContractEventFields {
	const fields = requiredStatKeyEvent(statKey);
	return { ...fields, filters: { ...fields.filters, ...filters } };
}

const SEASON_ROWS: readonly (readonly [
	id: string,
	title: string,
	statKey: StatKey,
	goal: number,
	badge: string,
	task: (goal: string) => string,
])[] = [
	[
		"season-kill-feed",
		"Keep the feed moving",
		"robotsKilled",
		250,
		"Killfeed regular",
		(goal) => `Destroy ${goal} robots`,
	],
	[
		"season-big-targets",
		"Big target energy",
		"giantsKilled",
		18,
		"Giant slayer",
		(goal) => `Destroy ${goal} giant robots`,
	],
	[
		"season-tank-buster",
		"Tank division",
		"tanksDestroyed",
		6,
		"Tank buster",
		(goal) => `Help destroy ${goal} Tanks`,
	],
	[
		"season-sentry-cleanup",
		"No more nests",
		"buildingsDestroyed",
		20,
		"Nest breaker",
		(goal) => `Destroy ${goal} robot buildings`,
	],
	[
		"season-buster-duty",
		"Buster duty",
		"sentryBustersDestroyed",
		12,
		"Buster control",
		(goal) => `Destroy ${goal} Sentry Busters`,
	],
	[
		"season-hatch-guardian",
		"Hatch guardian",
		"bombResets",
		15,
		"Hatch guardian",
		(goal) => `Send the bomb back ${goal} times`,
	],
	[
		"season-field-medic",
		"Field medic",
		"healing",
		100_000,
		"Field medic",
		(goal) => `Heal ${goal} health`,
	],
	[
		"season-heavy-hitter",
		"Heavy hitter",
		"damage",
		500_000,
		"Heavy hitter",
		(goal) => `Deal ${goal} damage`,
	],
	[
		"season-boss-breaker",
		"Break the boss",
		"bossDamage",
		80_000,
		"Boss breaker",
		(goal) => `Deal ${goal} damage to Tanks and Halloween bosses`,
	],
	[
		"season-precision",
		"Clean sightlines",
		"headshots",
		75,
		"Clean sightlines",
		(goal) => `Land ${goal} headshot kills`,
	],
	[
		"season-backstab-bulletin",
		"Backstab bulletin",
		"backstabs",
		30,
		"Backstab bulletin",
		(goal) => `Backstab ${goal} robots`,
	],
	[
		"season-revival-line",
		"Hold the line",
		"revives",
		24,
		"Hold the line",
		(goal) => `Revive ${goal} fallen mercs`,
	],
	[
		"season-credit-runner",
		"Credit runner",
		"creditsCollected",
		5000,
		"Credit runner",
		(goal) => `Pick up ${goal} credits`,
	],
	[
		"season-assist-count",
		"Team player",
		"assists",
		200,
		"Team player",
		(goal) => `Get ${goal} kill assists`,
	],
	[
		"season-rough-day",
		"Take the hit",
		"damageTaken",
		100_000,
		"Rough day",
		(goal) => `Take ${goal} damage`,
	],
	[
		"season-engineer-shift",
		"Engineer shift",
		"buildingsBuilt",
		60,
		"Engineer shift",
		(goal) => `Build ${goal} buildings`,
	],
	[
		"season-wave-sweep",
		"Wave sweep",
		"wavesCleared",
		40,
		"Wave sweep",
		(goal) => `Clear ${goal} waves`,
	],
	[
		"season-final-score",
		"Finish the season",
		"missionsCompleted",
		10,
		"Season finisher",
		(goal) => `Complete ${goal} missions`,
	],
];

export const SEASON_CONTRACTS: readonly SeasonContractDefinition[] =
	SEASON_ROWS.map(([id, title, statKey, goal, badge, task]) => ({
		badge,
		cadence: "season",
		description: task(count(goal)),
		goal,
		id,
		mapId: "any",
		mode: "rift",
		progress: 0,
		reward: { ...emptyContractReward(), badge },
		season: SEASON_KEY,
		statKey,
		title,
	}));

// A weapon is told apart by the kill icon TF2 puts in player_death's "weapon"
// field, as class mastery does (class-mastery.ts). Its Strange, Festive and
// Botkiller copies show the same icon. The Medi Gun heals: player_healed
// names no weapon, so it counts the Medic's healing.
const MASTERY_ROWS: readonly (readonly [
	className: string,
	weaponName: string,
	statKey: StatKey,
	goal: number,
	/** 1 for a class's stock weapon, 2 for an unlock. */
	masteryLevel: 1 | 2,
	/** The kill icon, or "" for a weapon that does not kill. */
	killIcon: string,
	task: (goal: string) => string,
])[] = [
	[
		"Scout",
		"Scattergun",
		"kills",
		150,
		1,
		"scattergun",
		(goal) => `Destroy ${goal} robots with the Scattergun`,
	],
	[
		"Soldier",
		"Rocket Launcher",
		"kills",
		120,
		1,
		"tf_projectile_rocket",
		(goal) => `Destroy ${goal} robots with the Rocket Launcher`,
	],
	[
		"Pyro",
		"Flamethrower",
		"kills",
		200,
		1,
		"flamethrower",
		(goal) => `Destroy ${goal} robots with the Flamethrower`,
	],
	[
		"Demoman",
		"Stickybomb Launcher",
		"kills",
		100,
		1,
		"tf_projectile_pipe_remote",
		(goal) => `Destroy ${goal} robots with the Stickybomb Launcher`,
	],
	[
		"Heavy",
		"Minigun",
		"kills",
		300,
		1,
		"minigun",
		(goal) => `Destroy ${goal} robots with the Minigun`,
	],
	[
		"Engineer",
		"Rescue Ranger",
		"kills",
		60,
		2,
		"rescue_ranger",
		(goal) => `Destroy ${goal} robots with the Rescue Ranger`,
	],
	[
		"Medic",
		"Medi Gun",
		"healing",
		75_000,
		1,
		"",
		(goal) => `Heal ${goal} health as Medic`,
	],
	[
		"Sniper",
		"Sniper Rifle",
		"headshots",
		40,
		1,
		"sniperrifle",
		(goal) => `Land ${goal} headshot kills with the Sniper Rifle`,
	],
	[
		"Spy",
		"Knife",
		"backstabs",
		20,
		1,
		"knife",
		(goal) => `Backstab ${goal} robots with the Knife`,
	],
	[
		"Scout",
		"Force-A-Nature",
		"kills",
		80,
		2,
		"force_a_nature",
		(goal) => `Destroy ${goal} robots with the Force-A-Nature`,
	],
	[
		"Soldier",
		"Direct Hit",
		"kills",
		60,
		2,
		"rocketlauncher_directhit",
		(goal) => `Destroy ${goal} robots with the Direct Hit`,
	],
	[
		"Pyro",
		"Powerjack",
		"kills",
		45,
		2,
		"powerjack",
		(goal) => `Destroy ${goal} robots with the Powerjack`,
	],
];

/** The bonus XP of a weapon mastery contract, by its level. */
const MASTERY_XP: Readonly<Record<1 | 2, number>> = { 1: 1500, 2: 2200 };

/** A weapon mastery contract, with the season key Admin's list keeps. */
type MasteryRow = MasteryContractDefinition & { season: string };

const masteryId = (className: string, weaponName: string) =>
	`mastery-${className.toLowerCase()}-${weaponName.toLowerCase().replaceAll(" ", "-")}`;

/** Each weapon mastery contract with the fields a game server counts it by. */
const MASTERY: readonly {
	contract: MasteryRow;
	fields: ContractEventFields;
}[] = MASTERY_ROWS.map(
	([className, weaponName, statKey, goal, masteryLevel, killIcon, task]) => {
		const bonusXp = MASTERY_XP[masteryLevel];
		return {
			contract: {
				bonusXp,
				cadence: "season",
				className,
				description: task(count(goal)),
				goal,
				id: masteryId(className, weaponName),
				mapId: "any",
				masteryLevel,
				mode: "rift",
				progress: 0,
				reward: { ...emptyContractReward(), bonusXp },
				season: SEASON_KEY,
				statKey,
				title: `${weaponName} mastery`,
				weaponName,
			},
			fields: countedBy(statKey, {
				player_class: className.toLowerCase(),
				...(killIcon ? { weapon: killIcon } : {}),
			}),
		};
	}
);

export const MASTERY_CONTRACTS: readonly MasteryContractDefinition[] =
	MASTERY.map((entry) => entry.contract);

/** "Tank division: Help destroy 6 Tanks", the line a game server shows. */
const serverName = (contract: { description: string; title: string }) =>
	`${contract.title}: ${contract.description}`;

/** The season board as game servers count it. */
export const SEASON_SERVER_CONTRACTS: readonly AdminContractDefinition[] =
	SEASON_CONTRACTS.map((contract) =>
		statContractServerRow(contract, countedBy(contract.statKey), {
			displayName: serverName(contract),
		})
	);

/** The weapon mastery contracts as game servers count them. */
export const MASTERY_SERVER_CONTRACTS: readonly AdminContractDefinition[] =
	MASTERY.map(({ contract, fields }) =>
		statContractServerRow(contract, fields, {
			displayName: serverName(contract),
		})
	);
