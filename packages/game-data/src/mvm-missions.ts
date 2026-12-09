import type { ContractEventFields } from "./contract-stat-events";

export type MvmMissionDifficulty =
	| "normal"
	| "intermediate"
	| "advanced"
	| "expert"
	| "nightmare";

export type MvmMissionSignature = "bomb-carrier" | "tank";
export type MvmContractStatKey =
	| "bombResets"
	| "creditsCollected"
	| "missionsCompleted"
	| "robotsKilled"
	| "tanksDestroyed"
	| "wavesCleared";

export interface MvmMissionDefinition {
	difficulty: MvmMissionDifficulty;
	id: string;
	mapId: string;
	name: string;
	popfile: string;
	signature: MvmMissionSignature;
	sourceUrl: string;
	waves: number;
}

export interface MvmGeneratedContract {
	actorField: ContractEventFields["actorField"];
	actorType: ContractEventFields["actorType"];
	amountField: string;
	cadence: "season";
	description: string;
	event: string;
	filters: Readonly<Record<string, string>>;
	goal: number;
	id: string;
	mapId: string;
	mission: string;
	mode: "rift";
	progress: number;
	reward: {
		badge: string;
		bonusXp: number;
		cosmetic: string;
		title: string;
	};
	statKey: MvmContractStatKey;
	title: string;
}

const POPULATION_REPOSITORY =
	"https://github.com/sigsegv-mvm/population/blob/master";

function mission(
	mapId: string,
	popfile: string,
	name: string,
	difficulty: MvmMissionDifficulty,
	waves: number,
	signature: MvmMissionSignature
): MvmMissionDefinition {
	return {
		difficulty,
		id: popfile,
		mapId,
		name,
		popfile,
		signature,
		sourceUrl: `${POPULATION_REPOSITORY}/${popfile}.pop`,
		waves,
	};
}

// Stock mission/popfile pairs and wave counts were checked against the
// community-maintained copies of Valve's population files. The runtime uses
// the tf_mvm_popfile identifier, so a mission contract remains exact even
// when several missions share one map.
export const MVM_MISSIONS: readonly MvmMissionDefinition[] = [
	mission("mvm_decoy", "mvm_decoy", "Doe's Drill", "normal", 8, "tank"),
	mission(
		"mvm_decoy",
		"mvm_decoy_intermediate",
		"Doe's Doom",
		"intermediate",
		7,
		"tank"
	),
	mission(
		"mvm_decoy",
		"mvm_decoy_intermediate2",
		"Day of Wreckening",
		"intermediate",
		6,
		"tank"
	),
	mission(
		"mvm_decoy",
		"mvm_decoy_advanced",
		"Disk Deletion",
		"advanced",
		8,
		"tank"
	),
	mission(
		"mvm_decoy",
		"mvm_decoy_advanced2",
		"Data Demolition",
		"advanced",
		6,
		"tank"
	),
	mission(
		"mvm_decoy",
		"mvm_decoy_advanced3",
		"Disintegration",
		"advanced",
		6,
		"tank"
	),
	mission("mvm_decoy", "mvm_decoy_expert1", "Desperation", "expert", 7, "tank"),
	mission("mvm_coaltown", "mvm_coaltown", "Crash Course", "normal", 6, "tank"),
	mission(
		"mvm_coaltown",
		"mvm_coaltown_intermediate",
		"Cave-in",
		"intermediate",
		6,
		"tank"
	),
	mission(
		"mvm_coaltown",
		"mvm_coaltown_intermediate2",
		"Quarry",
		"intermediate",
		6,
		"tank"
	),
	mission(
		"mvm_coaltown",
		"mvm_coaltown_advanced",
		"Ctrl+Alt+Destruction",
		"advanced",
		7,
		"tank"
	),
	mission(
		"mvm_coaltown",
		"mvm_coaltown_advanced2",
		"CPU Slaughter",
		"advanced",
		6,
		"tank"
	),
	mission(
		"mvm_coaltown",
		"mvm_coaltown_expert1",
		"Cataclysm",
		"expert",
		7,
		"tank"
	),
	mission("mvm_mannworks", "mvm_mannworks", "Mann-euvers", "normal", 7, "tank"),
	mission(
		"mvm_mannworks",
		"mvm_mannworks_intermediate",
		"Mean Machines",
		"intermediate",
		6,
		"tank"
	),
	mission(
		"mvm_mannworks",
		"mvm_mannworks_intermediate2",
		"Mann Hunt",
		"intermediate",
		6,
		"tank"
	),
	mission(
		"mvm_mannworks",
		"mvm_mannworks_advanced",
		"Machine Massacre",
		"advanced",
		7,
		"tank"
	),
	mission(
		"mvm_mannworks",
		"mvm_mannworks_expert1",
		"Mannslaughter",
		"expert",
		5,
		"tank"
	),
	mission(
		"mvm_mannworks",
		"mvm_mannworks_ironman",
		"Mech Mutilation",
		"advanced",
		3,
		"tank"
	),
	mission(
		"mvm_bigrock",
		"mvm_bigrock",
		"Benign Infiltration",
		"normal",
		6,
		"tank"
	),
	mission(
		"mvm_bigrock",
		"mvm_bigrock_advanced1",
		"Broken Parts",
		"advanced",
		7,
		"tank"
	),
	mission(
		"mvm_bigrock",
		"mvm_bigrock_advanced2",
		"Bone Shaker",
		"advanced",
		8,
		"tank"
	),
	mission(
		"mvm_mannhattan",
		"mvm_mannhattan",
		"Big Apple Barricade",
		"intermediate",
		6,
		"bomb-carrier"
	),
	mission(
		"mvm_mannhattan",
		"mvm_mannhattan_advanced1",
		"Empire Escalation",
		"advanced",
		6,
		"bomb-carrier"
	),
	mission(
		"mvm_mannhattan",
		"mvm_mannhattan_advanced2",
		"Metro Malice",
		"advanced",
		// TF2's own mvm_mannhattan_advanced2.pop has six Wave blocks.
		6,
		"bomb-carrier"
	),
	mission(
		"mvm_rottenburg",
		"mvm_rottenburg",
		"Village Vanguard",
		"intermediate",
		7,
		"tank"
	),
	mission(
		"mvm_rottenburg",
		"mvm_rottenburg_advanced1",
		"Hamlet Hostility",
		"advanced",
		7,
		"tank"
	),
	mission(
		"mvm_rottenburg",
		"mvm_rottenburg_advanced2",
		"Bavarian Botbash",
		"advanced",
		7,
		"tank"
	),
	mission(
		"mvm_ghost_town",
		"mvm_ghost_town",
		"Caliginous Caper",
		"nightmare",
		1,
		"tank"
	),
] as const;
