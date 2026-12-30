// The contracts of the stock MvM missions (three each: clear it, clear its
// final wave, its signature objective) and one contract for each stock MvM
// map. Each row counts an event the plugin can credit to a merc
// (contract-stat-events.ts). A bomb carrier counts through
// mvm_kill_robot_delivering_bomb, which the plugin raises for the merc who
// destroys any carrier (TF2's own only fires while the bomb is planted); TF2's
// mvm_bomb_carrier_killed names only the carrier's upgrade level. A mission
// or map contract pays its bars (contract-bars.ts), no item, title or XP.

import {
	type ContractEventFields,
	contractEventFields,
	requiredStatKeyEvent,
} from "./contract-stat-events";
import { emptyContractReward } from "./contract-types";
import type {
	MvmContractStatKey,
	MvmGeneratedContract,
	MvmMissionDefinition,
	MvmMissionSignature,
} from "./mvm-missions";
import { MVM_MISSIONS } from "./mvm-missions";
import { type StockMvmMapId, stockMvmMapLabel } from "./stock-map-labels";

/** The merc who stopped a bomb carrier. */
const CARRIER_STOPPED = contractEventFields("mvm_kill_robot_delivering_bomb");

const MISSION_SIGNATURES: Readonly<
	Record<
		MvmMissionSignature,
		{
			credit: ContractEventFields;
			description: (entry: MvmMissionDefinition) => string;
			goal: number;
			statKey: MvmContractStatKey;
		}
	>
> = {
	"bomb-carrier": {
		credit: CARRIER_STOPPED,
		description: (entry) =>
			`Stop 3 bomb carriers during ${entry.name}'s ${entry.waves}-wave route.`,
		goal: 3,
		statKey: "robotsKilled",
	},
	tank: {
		credit: requiredStatKeyEvent("tanksDestroyed"),
		description: (entry) =>
			`Help destroy a Tank during ${entry.name}'s ${entry.waves}-wave route.`,
		goal: 1,
		statKey: "tanksDestroyed",
	},
};

function missionContract(
	entry: MvmMissionDefinition,
	kind: string,
	credit: ContractEventFields,
	text: Pick<MvmGeneratedContract, "description" | "goal" | "statKey" | "title">
): MvmGeneratedContract {
	return {
		...credit,
		cadence: "season",
		description: text.description,
		goal: text.goal,
		id: `mission-${entry.id.replaceAll("_", "-")}-${kind}`,
		mapId: entry.mapId,
		mission: entry.popfile,
		mode: "rift",
		progress: 0,
		reward: emptyContractReward(),
		statKey: text.statKey,
		title: text.title,
	};
}

export const MVM_MISSION_CONTRACTS: readonly MvmGeneratedContract[] =
	MVM_MISSIONS.flatMap((entry) => {
		const signature = MISSION_SIGNATURES[entry.signature];
		return [
			missionContract(
				entry,
				"complete",
				requiredStatKeyEvent("missionsCompleted"),
				{
					description: `Complete ${entry.name} on ${stockMvmMapLabel(entry.mapId)}, all ${entry.waves} waves.`,
					goal: 1,
					statKey: "missionsCompleted",
					title: `${entry.name} clear`,
				}
			),
			missionContract(
				entry,
				"final-wave",
				{
					...requiredStatKeyEvent("wavesCleared"),
					filters: { wave: String(entry.waves) },
				},
				{
					description: `Clear wave ${entry.waves}, the final wave in ${entry.name}.`,
					goal: 1,
					statKey: "wavesCleared",
					title: `${entry.name} · final wave`,
				}
			),
			missionContract(entry, entry.signature, signature.credit, {
				description: signature.description(entry),
				goal: signature.goal,
				statKey: signature.statKey,
				title: `${entry.name} · ${entry.signature}`,
			}),
		];
	});

interface MapContractBlueprint {
	credit: ContractEventFields;
	/** The text, with the map's name passed in. */
	description: (map: string) => string;
	goal: number;
	mapId: StockMvmMapId;
	statKey: MvmContractStatKey;
	/** What follows "<map> · " in the title. */
	title: string;
}

const MAP_CONTRACT_BLUEPRINTS: readonly MapContractBlueprint[] = [
	{
		credit: requiredStatKeyEvent("bombResets"),
		description: (map) => `Reset two bomb pushes on ${map}'s tight streets.`,
		goal: 2,
		mapId: "mvm_rottenburg",
		statKey: "bombResets",
		title: "reset the push",
	},
	{
		credit: requiredStatKeyEvent("tanksDestroyed"),
		description: (map) =>
			`Help destroy two Tanks before they reach the hatch on ${map}.`,
		goal: 2,
		mapId: "mvm_mannworks",
		statKey: "tanksDestroyed",
		title: "tank division",
	},
	{
		credit: requiredStatKeyEvent("creditsCollected"),
		description: (map) => `Secure 2,000 MvM credits on ${map}.`,
		goal: 2000,
		mapId: "mvm_coaltown",
		statKey: "creditsCollected",
		title: "payroll",
	},
	{
		credit: CARRIER_STOPPED,
		description: (map) => `Stop three bomb carriers on ${map}'s open route.`,
		goal: 3,
		mapId: "mvm_bigrock",
		statKey: "robotsKilled",
		title: "convoy breaker",
	},
	{
		credit: CARRIER_STOPPED,
		description: (map) =>
			`Stop three bomb carriers before the ${map} gates fall.`,
		goal: 3,
		mapId: "mvm_mannhattan",
		statKey: "robotsKilled",
		title: "gate security",
	},
	{
		credit: CARRIER_STOPPED,
		description: (map) => `Stop five bomb carriers on ${map}'s split lanes.`,
		goal: 5,
		mapId: "mvm_decoy",
		statKey: "robotsKilled",
		title: "carrier control",
	},
	{
		credit: requiredStatKeyEvent("wavesCleared"),
		description: (map) => `Clear the ${map} endurance wave.`,
		goal: 1,
		mapId: "mvm_ghost_town",
		statKey: "wavesCleared",
		title: "endurance clear",
	},
];

export const MVM_MAP_CONTRACTS: readonly MvmGeneratedContract[] =
	MAP_CONTRACT_BLUEPRINTS.map((entry) => {
		const map = stockMvmMapLabel(entry.mapId);
		const title = `${map} · ${entry.title}`;
		return {
			...entry.credit,
			cadence: "season" as const,
			description: entry.description(map),
			goal: entry.goal,
			id: `map-${entry.mapId.replaceAll("_", "-")}-signature`,
			mapId: entry.mapId,
			mission: "any",
			mode: "rift" as const,
			progress: 0,
			reward: emptyContractReward(),
			statKey: entry.statKey,
			title,
		};
	});
