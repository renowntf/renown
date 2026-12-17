// The season's hat on a boss, TF2's B.M.O.C.: which bosses wear it, and the
// robot's preview with it on, for the model on the stage (boss-stage.tsx).

import type {
	CommunityGoalDefinition,
	MvmRobotDefinition,
	MvmRobotLoadout,
	MvmRobotPreview,
} from "@renown/game-data";
import { robotById } from "@renown/game-data";

/** The classes TF2 cuts the hat for: the stage bone-merges that cut onto
 * the robot's head, as TF2 would. A Tank and a Sentry Buster have no head
 * to put one on. */
const HAT_CLASSES = new Set([
	"demo",
	"engineer",
	"heavy",
	"medic",
	"pyro",
	"scout",
	"sniper",
	"soldier",
	"spy",
]);

export interface BossHat {
	/** TF2's item models for the stage, in the cut for the robot's class. */
	models: readonly string[];
}

/** The hat this robot wears as a boss in the festive season, or null: no
 * hat outside the season, and none on a Tank or a Sentry Buster. */
export function bossHat(
	robot: MvmRobotDefinition | null | undefined,
	festive: boolean
): BossHat | null {
	if (!(festive && robot)) {
		return null;
	}
	if (robot.kind === "tank" || robot.id === "sentry-buster") {
		return null;
	}
	const cut = (robot.className ?? "").toLowerCase().replace("demoman", "demo");
	return HAT_CLASSES.has(cut)
		? { models: [`player/items/all_class/xms_santa_hat_${cut}`] }
		: null;
}

/** The hat of a goal's boss, by the same rule. */
export function goalBossHat(
	definition: CommunityGoalDefinition,
	festive: boolean
): BossHat | null {
	return bossHat(robotById(definition.boss.robotId), festive);
}

/** The boss's robot as the stage draws it with the hat on: its template's
 * loadout, the hat in place of the hat its template gives it (TF2 lets one
 * hat replace another in the head slot), bonemerged like the rest. */
export function previewWithHat(
	preview: MvmRobotPreview,
	loadout: MvmRobotLoadout,
	hat: BossHat | null
): MvmRobotPreview {
	if (!hat) {
		return preview;
	}
	const ownHats = new Set(
		loadout.items.flatMap((item) =>
			item.head && item.model ? [item.model] : []
		)
	);
	return {
		...preview,
		wear: [
			...preview.wear.filter((worn) => !ownHats.has(worn.model)),
			...hat.models.map((model) => ({ model })),
		],
	};
}
