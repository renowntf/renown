// The community boss as its stage draws it: its head, its robot and the
// loadout the 3D stage builds it in. The page (boss-stage.tsx,
// community-view.tsx) and the test (robot-melee-shield.test.ts) read the
// same answer here.

import type {
	CommunityGoalDefinition,
	MvmRobotDefinition,
	MvmRobotPreview,
} from "@renown/game-data";
import { bossHeadStill, robotById } from "@renown/game-data";

import { type RobotStage, robotStage } from "../portal/robot-stage";
import { type BossHat, goalBossHat, previewWithHat } from "./boss-hat";

const FALLBACK_ICON = "/assets/renown/robots/heavy_giant.png";

export interface BossArt {
	/** Its head in its own cosmetics, for a tab or a row. */
	icon: string;
	/** The same head, big enough for the stage. */
	portrait: string;
	robot: MvmRobotDefinition | null;
	stage: RobotStage | null;
}

/** The boss's head, with the season's hat on in the festive season, and its
 * robot as the stage draws it (robot-stage.ts); a robot that is not in the
 * list shows TF2's giant Heavy icon. */
export function bossArt(
	definition: CommunityGoalDefinition,
	festive = false
): BossArt {
	const robot = robotById(definition.boss.robotId);
	const inHat = goalBossHat(definition, festive) !== null;
	return robot
		? {
				icon: bossHeadStill(robot, inHat),
				portrait: bossHeadStill(robot, inHat, "large"),
				robot,
				stage: robotStage(robot),
			}
		: {
				icon: FALLBACK_ICON,
				portrait: FALLBACK_ICON,
				robot: null,
				stage: null,
			};
}

/** The loadout the boss's stage builds it in: its template's (the same as
 * its robot file's), with the season's hat in place of its own hat. Null
 * only for a robot that carries nothing (the Tank): without a loadout the
 * stage would show the robot model as it is, holding the stock weapon it
 * was built with. */
export function bossPreview(
	art: BossArt,
	hat: BossHat | null
): MvmRobotPreview | null {
	const loadout = art.robot?.loadout;
	return art.stage?.preview && loadout
		? previewWithHat(art.stage.preview, loadout, hat)
		: null;
}
