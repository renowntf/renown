// What the 3D stage draws for a robot: its model, and with its popfile
// loadout the preview (robotPreview in @renown/game-data) that titan.tf's
// stage builds it in (lib/tf-stage-renown/robot): the item models it holds
// and wears, the stand pose of the weapon in its hands, BLU. The robot file,
// the wanted poster and the community boss all draw robots through this,
// and robot-stage.test.ts holds it to every robot's template.

import type { MvmRobotDefinition, MvmRobotPreview } from "@renown/game-data";
import { robotPreview } from "@renown/game-data";

import { robotModelUrl } from "@/lib/tf-stage-renown/robot";

export const ROBOT_ASSETS = "/assets/renown/robots";

/** The MercStage inputs that draw a robot. */
export interface RobotStage {
	modelUrl: string;
	/** Its loadout for the stage; null for the Tank, which carries nothing. */
	preview: MvmRobotPreview | null;
}

/** The model name of the Tank. */
const TANK_MODEL = "tank";

/** The robot as the stage draws it: its main loadout, the most common
 * template of its name (the roster's loadout; the loadouts some missions
 * give it instead stay in loadoutVariants). */
export function robotStage(robot: MvmRobotDefinition): RobotStage {
	const { loadout } = robot;
	if (!loadout) {
		return { modelUrl: robotModelUrl(TANK_MODEL), preview: null };
	}
	const preview = robotPreview(loadout);
	return { modelUrl: robotModelUrl(preview.model), preview };
}
