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
	actorField: "all" | "player";
	actorType: "auto" | "index";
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

const MISSION_SIGNATURES: Readonly<
	Record<
		MvmMissionSignature,
		{
			actorField: "player";
			actorType: "auto";
			amountField: string;
			description: (entry: MvmMissionDefinition) => string;
			event: string;
			goal: number;
			statKey: MvmContractStatKey;
		}
	>
> = {
	"bomb-carrier": {
		actorField: "player",
		actorType: "auto",
		amountField: "",
		description: (entry) =>
			`Stop bomb carriers during ${entry.name}'s ${entry.waves}-wave route.`,
		event: "mvm_kill_robot_delivering_bomb",
		goal: 3,
		statKey: "robotsKilled",
	},
	tank: {
		actorField: "player",
		actorType: "auto",
		amountField: "",
		description: (entry) =>
			`Destroy a tank during ${entry.name}'s ${entry.waves}-wave route.`,
		event: "mvm_tank_destroyed_by_players",
		goal: 1,
		statKey: "tanksDestroyed",
	},
};

function missionReward(mission: MvmMissionDefinition, title: string) {
	return {
		badge: "",
		bonusXp: 0,
		cosmetic: `${mission.mapId}-mission-banner`,
		title,
	};
}

export const MVM_MISSION_CONTRACTS: readonly MvmGeneratedContract[] =
	MVM_MISSIONS.flatMap((entry) => {
		const id = entry.id.replaceAll("_", "-");
		const signature = MISSION_SIGNATURES[entry.signature];
		const contracts: MvmGeneratedContract[] = [
			{
				actorField: "all",
				actorType: "index",
				amountField: "",
				cadence: "season",
				description: `Complete ${entry.name} on ${entry.mapId} using its ${entry.waves}-wave population file.`,
				event: "mvm_mission_complete",
				filters: {},
				goal: 1,
				id: `mission-${id}-complete`,
				mapId: entry.mapId,
				mission: entry.popfile,
				mode: "rift",
				progress: 0,
				reward: missionReward(entry, `${entry.name} clear`),
				statKey: "missionsCompleted",
				title: `${entry.name} clear`,
			},
			{
				actorField: "all",
				actorType: "index",
				amountField: "",
				cadence: "season",
				description: `Clear wave ${entry.waves}, the final wave in ${entry.name}.`,
				event: "mvm_wave_complete",
				filters: { wave: String(entry.waves) },
				goal: 1,
				id: `mission-${id}-final-wave`,
				mapId: entry.mapId,
				mission: entry.popfile,
				mode: "rift",
				progress: 0,
				reward: missionReward(entry, `${entry.name} finisher`),
				statKey: "wavesCleared",
				title: `${entry.name} · final wave`,
			},
			{
				actorField: signature.actorField,
				actorType: signature.actorType,
				amountField: signature.amountField,
				cadence: "season",
				description: signature.description(entry),
				event: signature.event,
				filters: {},
				goal: signature.goal,
				id: `mission-${id}-${entry.signature}`,
				mapId: entry.mapId,
				mission: entry.popfile,
				mode: "rift",
				progress: 0,
				reward: missionReward(entry, `${entry.name} specialist`),
				statKey: signature.statKey,
				title: `${entry.name} · ${entry.signature}`,
			},
		];
		return contracts;
	});

const MAP_CONTRACT_BLUEPRINTS = [
	{
		description: "Reset two bomb pushes on Rottenburg's tight streets.",
		event: "mvm_bomb_reset_by_player",
		goal: 2,
		mapId: "mvm_rottenburg",
		statKey: "bombResets",
		title: "Rottenburg · reset the push",
	},
	{
		description: "Destroy two tanks before Mannworks reaches the hatch.",
		event: "mvm_tank_destroyed_by_players",
		goal: 2,
		mapId: "mvm_mannworks",
		statKey: "tanksDestroyed",
		title: "Mannworks · tank division",
	},
	{
		description: "Secure 2,000 MvM credits on Coal Town.",
		event: "mvm_pickup_currency",
		goal: 2000,
		mapId: "mvm_coaltown",
		statKey: "creditsCollected",
		title: "Coal Town · payroll",
	},
	{
		description: "Stop three bomb carriers on Bigrock's open route.",
		event: "mvm_kill_robot_delivering_bomb",
		goal: 3,
		mapId: "mvm_bigrock",
		statKey: "robotsKilled",
		title: "Bigrock · convoy breaker",
	},
	{
		description: "Stop three bomb carriers before the Mannhattan gates fall.",
		event: "mvm_kill_robot_delivering_bomb",
		goal: 3,
		mapId: "mvm_mannhattan",
		statKey: "robotsKilled",
		title: "Mannhattan · gate security",
	},
	{
		description: "Break five bomb carriers on Decoy's split lanes.",
		event: "mvm_bomb_carrier_killed",
		goal: 5,
		mapId: "mvm_decoy",
		statKey: "robotsKilled",
		title: "Decoy · carrier control",
	},
	{
		description: "Clear the Ghost Town endurance wave.",
		event: "mvm_wave_complete",
		goal: 1,
		mapId: "mvm_ghost_town",
		statKey: "wavesCleared",
		title: "Ghost Town · endurance clear",
	},
] as const;

export const MVM_MAP_CONTRACTS: readonly MvmGeneratedContract[] =
	MAP_CONTRACT_BLUEPRINTS.map((entry) => ({
		actorField: entry.event === "mvm_wave_complete" ? "all" : "player",
		actorType: entry.event === "mvm_wave_complete" ? "index" : "auto",
		amountField:
			entry.event === "mvm_pickup_currency" ? "currency" : ("" as const),
		cadence: "season" as const,
		description: entry.description,
		event: entry.event,
		filters: {},
		goal: entry.goal,
		id: `map-${entry.mapId.replaceAll("_", "-")}-signature`,
		mapId: entry.mapId,
		mission: "any",
		mode: "rift" as const,
		progress: 0,
		reward: {
			badge: "",
			bonusXp: 0,
			cosmetic: `${entry.mapId}-map-banner`,
			title: `${entry.title} complete`,
		},
		statKey: entry.statKey,
		title: entry.title,
	}));
