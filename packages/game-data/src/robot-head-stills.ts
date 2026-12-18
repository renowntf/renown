// The picture of a robot's head: a still of that robot's own 3D head wearing
// its own cosmetics, the way titan.tf shows a bounty's head. Everywhere the
// site shows a robot by its head, it shows one of these.
//
// tools/robot-heads-render.ts draws one still per look: the robot model, its
// head scale and the cosmetics its popfile template gives it. Robots that
// look the same (a Crit Soldier and a plain Soldier) share one still. On a
// mission whose popfile dresses a robot differently (loadoutVariants) the
// still is that mission's. A community boss wears the season's hat in place of
// its own while the festive season runs, so each boss has a still in that too.

import { AOT_ONLY_ROBOTS } from "./aot-robots";
import { ROTATION_BOSS_ROBOT_IDS } from "./community-goals-rotation";
import { DEFAULT_COMMUNITY_GOALS } from "./community-goals-smissmas";
import { MVM_MISSIONS } from "./mvm-missions";
import type { MvmRobotLoadout } from "./mvm-robot-loadout";
import {
	type MvmRobotLoadouts,
	robotDrawsItems,
	robotLoadoutOn,
} from "./mvm-robot-preview";
import {
	MVM_ROBOTS,
	type MvmRobotDefinition,
	robotById,
	robotsOfMission,
} from "./mvm-robots";
import { SANTA_HAT } from "./smissmas";

/** Where the stills are served from. */
export const ROBOT_HEAD_STILLS_URL = "/assets/renown/robots/heads";

/** The stills' sizes in pixels, square: `list` for rows and tiles (up to 64
 * CSS pixels on a phone's screen), `large` for a head on its own. */
export const ROBOT_HEAD_STILL_PX = { large: 512, list: 192 } as const;
export type RobotHeadStillSize = keyof typeof ROBOT_HEAD_STILL_PX;

/**
 * Looks no still is drawn of yet, each with the still shown in its place: the
 * same robot model with no cosmetics, never a blank card. Two AOT-only
 * bosses wear hats no stock robot wears. Drawing the look
 * (tools/robot-heads-render.ts) makes its stand-in stale, and a test says so.
 */
export const HEAD_STILL_STAND_INS: Readonly<Record<string, string>> = {
	// Mad Bomber (Attack on Teufort)
	"demo_boss.all_reckoning_bolgan_demo": "demo_boss",
	// Hephaestus (Attack on Teufort)
	"heavy_boss.heavy_big_chief.sept2014_unshaved_bear": "heavy_boss",
};

/** Wave icons with no picture in the asset store (tools/robot-icons.py) yet,
 * each with the icon shown in its place: the same weapon's giant icon. */
export const ROBOT_ICON_STAND_INS: Readonly<Record<string, string>> = {
	// Fire Starter Heavy (Attack on Teufort)
	heavy_heater: "heavy_heater_giant",
};

/** The Tank carries no loadout: its still is the Tank itself. */
const TANK_LOOK = "tank";

/** The last part of a model path: "player/items/demo/crown" is "crown". */
function modelName(model: string): string {
	return model.slice(model.lastIndexOf("/") + 1);
}

/**
 * The name of the head a robot with this loadout has, which is its still's
 * file name: the robot model, then each cosmetic it wears (with its paint),
 * then its head scale. "heavy_boss.trn_heavy_knight" is Captain Punch.
 */
export function robotHeadLook(loadout: MvmRobotLoadout | null): string {
	if (!loadout) {
		return TANK_LOOK;
	}
	const parts = [loadout.model];
	if (robotDrawsItems(loadout.model)) {
		const worn = loadout.items.flatMap((item) =>
			item.slot === "cosmetic" && item.model
				? [
						item.paint === undefined
							? modelName(item.model)
							: `${modelName(item.model)}-${item.paint.toString(16)}`,
					]
				: []
		);
		parts.push(...worn.sort());
	}
	if (loadout.headScale !== undefined) {
		parts.push(`x${Math.round(loadout.headScale * 100)}`);
	}
	return parts.join(".");
}

/**
 * A loadout with the season's hat (TF2's B.M.O.C., in the cut for the robot's
 * class) in place of the hat it has: TF2 lets one hat replace another in the
 * head slot. Null for a robot with no head to put one on, the Tank and the
 * Sentry Buster.
 */
export function loadoutInSeasonHat(
	loadout: MvmRobotLoadout | null
): MvmRobotLoadout | null {
	if (!(loadout && robotDrawsItems(loadout.model))) {
		return null;
	}
	const cut = loadout.model.replace("_boss", "");
	return {
		...loadout,
		items: [
			...loadout.items.filter((item) => !item.head),
			{
				head: true,
				id: SANTA_HAT.defindex,
				model: SANTA_HAT.model
					.replace("models/", "")
					.replace(".mdl", "")
					.replace("%s", cut),
				slot: "cosmetic",
			},
		],
	};
}

/** Where TF2's wave bar icons are served from (tools/robot-icons.py). */
export const ROBOT_ICONS_URL = "/assets/renown/robots";

/** A wave bar icon's picture: "demoknight" is the Demoknight's sword. */
export function robotIconUrl(icon: string): string {
	return `${ROBOT_ICONS_URL}/${icon}.png`;
}

/**
 * The badge on a robot's head: TF2's wave bar icon of that robot, the one
 * the mission gives it (its usual one without a mission). Variants of a class
 * often share a head (a Demoknight and a Demoman, the Soldiers), and the icon
 * tells them apart. None for the Tank: it has no head, and its picture is
 * the whole Tank already.
 */
export function robotHeadBadge(
	robot: Pick<MvmRobotDefinition, "icon" | "kind" | "missions">,
	missionId?: string | null
): string | null {
	if (robot.kind === "tank") {
		return null;
	}
	const sighting = missionId
		? robot.missions.find((each) => each.missionId === missionId)
		: undefined;
	const icon = sighting?.icon ?? robot.icon;
	return robotIconUrl(ROBOT_ICON_STAND_INS[icon] ?? icon);
}

/** The still of a look. */
export function robotHeadStillUrl(
	look: string,
	size: RobotHeadStillSize = "list"
): string {
	return size === "large"
		? `${ROBOT_HEAD_STILLS_URL}/large/${look}.webp`
		: `${ROBOT_HEAD_STILLS_URL}/${look}.webp`;
}

/** A robot's head still: in the loadout one mission gives it, or its usual
 * one without a mission. */
export function robotHeadStill(
	robot: MvmRobotLoadouts,
	missionId?: string | null,
	size: RobotHeadStillSize = "list"
): string {
	const look = robotHeadLook(robotLoadoutOn(robot, missionId));
	return robotHeadStillUrl(HEAD_STILL_STAND_INS[look] ?? look, size);
}

/** A community boss's head in the season's hat, or as it is when the hat does
 * not fit it. */
export function bossHeadStill(
	robot: MvmRobotLoadouts,
	inSeasonHat: boolean,
	size: RobotHeadStillSize = "list"
): string {
	const hatted = inSeasonHat ? loadoutInSeasonHat(robot.loadout) : null;
	return hatted
		? robotHeadStillUrl(robotHeadLook(hatted), size)
		: robotHeadStill(robot, null, size);
}

/** A robot as a game server reports it in the middle of a run. */
export interface RobotOnWave {
	giant: boolean;
	/** The wave icon its popfile gives it. */
	icon: string | null | undefined;
	mapId: string;
	maxHealth?: number | null;
	/** The mission's name. */
	missionTitle: string | null | undefined;
}

type RobotMatch = ReturnType<typeof robotsOfMission>[number];

/**
 * What a robot known by its wave icon only (the live radar) is on its
 * mission: what `read` says of the robot with that icon. Two robots of one
 * mission can share an icon, so their size and then their health tell them
 * apart. Null when they do not, and for a robot of a Workshop mission:
 * nothing is better than another robot's.
 */
function readOnWave(
	robot: RobotOnWave,
	read: (match: RobotMatch, missionId: string) => string
): string | null {
	const mission = MVM_MISSIONS.find(
		(each) => each.mapId === robot.mapId && each.name === robot.missionTitle
	);
	if (!(mission && robot.icon)) {
		return null;
	}
	let matches = robotsOfMission(mission.id).filter(
		({ sighting }) => sighting.icon === robot.icon
	);
	const narrow = (test: (match: RobotMatch) => boolean) => {
		const kept = matches.filter(test);
		matches = kept.length > 0 ? kept : matches;
	};
	const only = () => {
		const said = new Set(matches.map((match) => read(match, mission.id)));
		return said.size === 1 ? ([...said][0] ?? null) : null;
	};
	if (only() === null) {
		narrow(({ robot: { kind } }) =>
			robot.giant ? kind !== "robot" : kind === "robot"
		);
	}
	if (only() === null) {
		narrow(({ sighting }) => sighting.health === robot.maxHealth);
	}
	return only();
}

/** The head of a robot on the live radar, in its mission's cosmetics. */
export function robotHeadOnWave(robot: RobotOnWave): string | null {
	return readOnWave(robot, (match, missionId) =>
		robotHeadStill(match.robot, missionId)
	);
}

/** The name of a robot on the live radar: "Demoknight", where its class
 * alone would say Demoman. */
export function robotNameOnWave(robot: RobotOnWave): string | null {
	return readOnWave(robot, (match) => match.robot.name);
}

/** Every look a robot of the roster (and of the robots only AOT has) has, and
 * every community boss's in the season's hat, by its name, with a loadout
 * that has it: what the render tool draws. */
export function robotHeadLooks(): ReadonlyMap<string, MvmRobotLoadout | null> {
	const looks = new Map<string, MvmRobotLoadout | null>();
	for (const robot of [...MVM_ROBOTS, ...AOT_ONLY_ROBOTS]) {
		const loadouts = [
			robot.loadout,
			...(robot.loadoutVariants ?? []).map((variant) => variant.loadout),
		];
		for (const loadout of loadouts) {
			const look = robotHeadLook(loadout);
			if (!looks.has(look)) {
				looks.set(look, loadout);
			}
		}
	}
	const bossRobotIds = new Set([
		...ROTATION_BOSS_ROBOT_IDS,
		...DEFAULT_COMMUNITY_GOALS.map((goal) => goal.boss.robotId),
	]);
	for (const robotId of bossRobotIds) {
		const hatted = loadoutInSeasonHat(robotById(robotId)?.loadout ?? null);
		if (hatted) {
			looks.set(robotHeadLook(hatted), hatted);
		}
	}
	return looks;
}
