// The robots of the size test: one wave from all five camps at once, as many
// as TF2 lets in (22), with one giant and one tank on the bomb path. It asks
// of the server what a full wave of an Expedition asks.

import { CAMPS } from "./routes";

export const MAP_NAME = "mvm_renown_world";

/** What the map and its mission call each other's things. */
export const NAMED = {
	bomb: "intel",
	tankDead: "boss_dead_relay",
	tankDeploys: "boss_deploy_relay",
	tankPath: "tank_path_",
	win: "bots_win",
} as const;

/** The spawn of a camp. The first has the name the missions of Valve use. */
export const spawnOf = (label: string): string =>
	label === CAMPS[0]?.label ? "spawnbot" : `spawnbot_${label.toLowerCase()}`;

/** TF2 lets this many robots in at once. */
export const MOST_ROBOTS = 22;

interface Squad {
	active: number;
	camp: number;
	/** Lines of its TFBot block. */
	robot: readonly string[];
	total: number;
}

const SQUADS: readonly Squad[] = [
	{ active: 7, camp: 0, robot: ["Class Scout", "Skill Easy"], total: 28 },
	{
		active: 1,
		camp: 0,
		robot: [
			"Class Soldier",
			'Name "Giant Soldier"',
			"ClassIcon soldier_giant",
			"Skill Normal",
			"Health 3800",
			"Attributes MiniBoss",
		],
		total: 2,
	},
	{ active: 4, camp: 1, robot: ["Class Soldier", "Skill Easy"], total: 16 },
	{ active: 4, camp: 2, robot: ["Class Demoman", "Skill Easy"], total: 16 },
	{ active: 3, camp: 3, robot: ["Class Pyro", "Skill Easy"], total: 12 },
	{ active: 3, camp: 4, robot: ["Class Heavyweapons", "Skill Easy"], total: 12 },
];

const inTabs = (depth: number, lines: readonly string[]): string[] =>
	lines.map((line) => "\t".repeat(depth) + line);

const block = (name: string, body: readonly string[]): string[] => [
	name,
	"{",
	...inTabs(1, body),
	"}",
];

function squad({ active, camp, robot, total }: Squad): string[] {
	const label = CAMPS[camp]?.label;
	if (!label) {
		throw new Error(`no camp ${camp}`);
	}
	return block("WaveSpawn", [
		`Where ${spawnOf(label)}`,
		`TotalCount ${total}`,
		`MaxActive ${active}`,
		`SpawnCount ${active}`,
		"WaitBeforeStarting 0",
		"WaitBetweenSpawns 5",
		"TotalCurrency 100",
		...block("TFBot", robot),
	]);
}

const event = (name: string, target: string): string[] =>
	block(name, [`Target ${target}`, "Action Trigger"]);

export function missionText(): string {
	const wave = block("Wave", [
		"WaitWhenDone 65",
		"Checkpoint Yes",
		...SQUADS.flatMap(squad),
		...block("WaveSpawn", [
			"TotalCount 1",
			"MaxActive 1",
			"SpawnCount 1",
			"WaitBeforeStarting 20",
			"TotalCurrency 100",
			...block("Tank", [
				"Health 15000",
				"Speed 75",
				'Name "tankboss"',
				`StartingPathTrackNode "${NAMED.tankPath}1"`,
				...event("OnKilledOutput", NAMED.tankDead),
				...event("OnBombDroppedOutput", NAMED.tankDeploys),
			]),
		]),
	]);
	const mission = block("Mission", [
		"Objective DestroySentries",
		"InitialCooldown 30",
		`Where ${spawnOf(CAMPS[0]?.label ?? "")}`,
		"BeginAtWave 1",
		"RunForThisManyWaves 1",
		"CooldownTime 40",
		...block("TFBot", ["Template T_TFBot_SentryBuster"]),
	]);
	return [
		"#base robot_giant.pop",
		"#base robot_standard.pop",
		"",
		...block("WaveSchedule", [
			"StartingCurrency 400",
			"RespawnWaveTime 5",
			"CanBotsAttackWhileInSpawnRoom no",
			...mission,
			...wave,
		]),
		"",
	].join("\n");
}

/** Robots that can be there at the same time, the tank not counted. */
export const mostAtOnce = (): number =>
	SQUADS.reduce((sum, { active }) => sum + active, 0);
