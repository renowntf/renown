// The picture of a robot's head: a still of that robot's own 3D head wearing
// its own cosmetics, the way titan.tf shows a bounty's head. Everywhere the
// site shows a robot by its head, it shows one of these.
//
// tools/robot-heads-render.ts draws one still per look: the robot model, its
// head scale and the cosmetics its popfile template gives it. Robots that
// look the same (a Crit Soldier and a plain Soldier) share one still. On a
// mission whose popfile dresses a robot differently (loadoutVariants) the
// still is that mission's.

import type { MvmRobotLoadout } from "./mvm-robot-loadout";
import {
	type MvmRobotLoadouts,
	robotDrawsItems,
	robotLoadoutOn,
} from "./mvm-robot-preview";
import { MVM_MISSIONS } from "./mvm-missions";
import { MVM_ROBOTS, robotsOfMission } from "./mvm-robots";

/** Where the stills are served from. */
export const ROBOT_HEAD_STILLS_URL = "/assets/renown/robots/heads";

/** The stills' sizes in pixels, square: `list` for rows and tiles (up to 64
 * CSS pixels on a phone's screen), `large` for a head on its own. */
export const ROBOT_HEAD_STILL_PX = { large: 512, list: 192 } as const;
export type RobotHeadStillSize = keyof typeof ROBOT_HEAD_STILL_PX;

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
	return robotHeadStillUrl(
		robotHeadLook(robotLoadoutOn(robot, missionId)),
		size
	);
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

/**
 * The head of a robot known by its wave icon only (the live radar): the look
 * of the robot with that icon on the mission. Two robots of one mission can
 * share an icon and not a hat, so their size and then their health tell them
 * apart. Null when they do not, and for a robot of a Workshop mission: no
 * head is better than another robot's.
 */
export function robotHeadOnWave(robot: RobotOnWave): string | null {
	const mission = MVM_MISSIONS.find(
		(each) => each.mapId === robot.mapId && each.name === robot.missionTitle
	);
	if (!(mission && robot.icon)) {
		return null;
	}
	let matches = robotsOfMission(mission.id).filter(
		({ sighting }) => sighting.icon === robot.icon
	);
	const narrow = (test: (match: (typeof matches)[number]) => boolean) => {
		const kept = matches.filter(test);
		matches = kept.length > 0 ? kept : matches;
	};
	const look = () => {
		const stills = new Set(
			matches.map((match) => robotHeadStill(match.robot, mission.id))
		);
		return stills.size === 1 ? ([...stills][0] ?? null) : null;
	};
	if (look() === null) {
		narrow(({ robot: { kind } }) =>
			robot.giant ? kind !== "robot" : kind === "robot"
		);
	}
	if (look() === null) {
		narrow(({ sighting }) => sighting.health === robot.maxHealth);
	}
	return look();
}

/** Every look a robot of the roster has, by its name, with a loadout that
 * has it: what the render tool draws. */
export function robotHeadLooks(): ReadonlyMap<string, MvmRobotLoadout | null> {
	const looks = new Map<string, MvmRobotLoadout | null>();
	for (const robot of MVM_ROBOTS) {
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
	return looks;
}
