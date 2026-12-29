// The robots a player may put in a mission of the Mission workshop: each one
// of the site's roster (mvm-robots.ts, so it has its name, its head and its
// 3D model) with what a popfile calls it. "@Class" is a plain robot of that
// class; every other name is a template of TF2's own robot_standard.pop or
// robot_giant.pop, which the written popfile includes. The Tank has none.
//
// Engineers and Sentry Busters are not here: they need nest spots and a
// Mission block, not a wave group.

import { gauntletTemplate } from "./gauntlet-procgen-catalog";
import { TF_CLASS_IDS, type TfClassId } from "./live-match";
import { type MvmRobotDefinition, robotById } from "./mvm-robots";

/** Roster id to template, in the order the picker lists them. */
const TEMPLATES: Readonly<Record<string, string>> = {
	scout: "@Scout",
	"force-a-nature-scout": "T_TFBot_Scout_FAN",
	"shortstop-scout": "T_TFBot_Scout_Shortstop",
	"minor-league-scout": "T_TFBot_Scout_Sandman",
	"hyper-league-scout": "T_TFBot_Scout_Sandman_FastCharge",
	"super-scout": "T_TFBot_Giant_Scout_Fast",
	"force-a-nature-super-scout": "T_TFBot_Giant_Scout_FAN",
	"giant-jumping-sandman": "T_TFBot_Giant_Scout_Jumping_Sandman",
	"major-league-scout": "T_TFBot_Giant_Scout_Baseball",
	"giant-scout": "T_TFBot_Giant_Scout_Bonk",
	"armored-sandman-scout": "T_TFBot_Giant_Scout_Baseball_Armored",
	soldier: "@Soldier",
	"buff-soldier": "T_TFBot_Soldier_Buff_Banner",
	"extended-buff-soldier": "T_TFBot_Soldier_Extended_Buff_Banner",
	"extended-conch-soldier": "T_TFBot_Soldier_Extended_Concheror",
	"extended-backup-soldier": "T_TFBot_Soldier_Extended_Battalion",
	"blast-soldier": "T_TFBot_Soldier_RocketPush",
	"black-box-soldier": "T_TFBot_Soldier_RocketShotgun",
	"giant-soldier": "T_TFBot_Giant_Soldier",
	"giant-rapid-fire-soldier": "T_TFBot_Giant_Soldier_Spammer",
	"giant-burst-fire-soldier": "T_TFBot_Soldier_BurstFire",
	"giant-charged-soldier": "T_TFBot_Giant_Soldier_Crit",
	"giant-blast-soldier": "T_TFBot_Giant_Soldier_RocketPush",
	"giant-black-box-soldier": "T_TFBot_Giant_Soldier_RocketShotgun",
	"colonel-barrage": "T_TFBot_Giant_Soldier_SlowBarrage",
	"giant-buff-banner-soldier": "T_TFBot_Giant_Soldier_Extended_Buff_Banner",
	"giant-concheror-soldier": "T_TFBot_Giant_Soldier_Extended_Concheror",
	"giant-battalion-soldier": "T_TFBot_Giant_Soldier_Extended_Battalion",
	"sergeant-crits": "T_TFBot_Chief_Soldier",
	"chief-blast-soldier": "T_TFBot_Chief_Soldier_RocketPush",
	pyro: "@Pyro",
	"flare-pyro": "T_TFBot_Pyro_Flaregun",
	"fast-scorch-shot": "T_TFBot_ScorchShot_FastShot",
	"giant-pyro": "T_TFBot_Giant_Pyro",
	"giant-flare-pyro": "T_TFBot_Giant_Pyro_Flare_Spammer",
	demoman: "@Demoman",
	"burst-fire-demo": "T_TFBot_Demo_Burst",
	demoknight: "T_TFBot_Demoman_Knight",
	"samurai-demo": "T_TFBot_Demoman_Samurai",
	"giant-rapid-fire-demoman": "T_TFBot_Giant_Demo_RapidFire",
	"giant-burst-fire-demo": "T_TFBot_Giant_Demo_Burst",
	"giant-demoknight": "T_TFBot_Giant_DemoMan_PrinceTavish",
	"sir-nukesalot": "T_TFBot_Chief_Demo_Atomic",
	"major-bomber": "T_TFBot_Giant_Metalbeard",
	heavy: "@Heavyweapons",
	"heavy-shotgun": "T_TFBot_Heavyweapons_Shotgun",
	"heavyweight-champ": "T_TFBot_Heavyweapons_Heavyweight_Champ",
	"heavy-mittens": "T_TFBot_Heavyweapons_Gnome",
	"steel-gauntlet": "T_TFBot_Heavyweapons_Fist",
	"steel-gauntlet-pusher": "T_TFBot_Heavy_IronFist_Airblast",
	"giant-heavy": "T_TFBot_Giant_Heavyweapons",
	"giant-deflector-heavy": "T_TFBot_Giant_Heavyweapons_Deflector",
	"giant-shotgun-heavy": "T_TFBot_Giant_Heavyweapons_Shotgun",
	"giant-heal-on-kill-heavy": "T_TFBot_Giant_Heavyweapons_HealOnKill",
	"captain-punch": "T_TFBot_Chief_Gauntlet",
	"quick-fix-medic": "T_TFBot_Medic_QuickFix",
	"uber-medic": "T_TFBot_Medic",
	"giant-medic": "T_TFBot_Giant_Medic",
	sniper: "T_TFBot_Sniper",
	bowman: "T_TFBot_Sniper_Huntsman",
	"razorback-sniper": "T_TFBot_Sniper_Razorback",
	"sydney-sniper": "T_TFBot_Sniper_Sydney_Sleeper",
	spy: "T_TFBot_Spy",
};

export const PLAYER_MISSION_TANK = "tank";

export interface PlayerMissionRobot {
	/** Has a boss's health. */
	boss: boolean;
	/** Null for the Tank. */
	classId: TfClassId | null;
	/** Comes at a giant's size. */
	giant: boolean;
	/** What it has when it walks in; 0 for the Tank, which the maker sets. */
	health: number;
	id: string;
	name: string;
	/** Its file in the roster: the head, the wave bar icon and the 3D model. */
	robot: MvmRobotDefinition;
	/** The popfile's word for it, "@Class" for a plain robot; "" for the Tank. */
	template: string;
}

function entryOf(id: string, template: string): PlayerMissionRobot {
	const robot = robotById(id);
	if (!robot) {
		throw new Error(`No robot ${id} in the roster`);
	}
	const known = gauntletTemplate(template);
	const className = robot.className?.toLowerCase() ?? "";
	return {
		boss: known?.boss ?? false,
		classId: TF_CLASS_IDS.find((entry) => entry === className) ?? null,
		giant: known?.giant ?? false,
		health: known?.health || robot.health,
		id,
		name: robot.name,
		robot,
		template,
	};
}

/** Every robot a mission may send, by class, the Tank last. */
export const PLAYER_MISSION_ROBOTS: readonly PlayerMissionRobot[] = [
	...Object.entries(TEMPLATES).map(([id, template]) => entryOf(id, template)),
	entryOf(PLAYER_MISSION_TANK, ""),
];

const BY_ID = new Map(PLAYER_MISSION_ROBOTS.map((robot) => [robot.id, robot]));

export function playerMissionRobot(id: string): PlayerMissionRobot | undefined {
	return BY_ID.get(id);
}

/** The robots of one class, giants or not; of the Tank for a null class. */
export function playerMissionRobotsOf(
	classId: TfClassId | null,
	giant: boolean
): PlayerMissionRobot[] {
	return PLAYER_MISSION_ROBOTS.filter(
		(robot) =>
			robot.classId === classId && (classId === null || robot.giant === giant)
	);
}
