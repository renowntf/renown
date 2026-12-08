// The season's hat on a boss, TF2's B.M.O.C.: one answer for the three
// places it shows. The model on the boss's head (boss-stage.tsx), the hat
// icon by its name (boss-bar.tsx) and the line about it in its lore
// (goal-view.tsx) all ask here, so the page never names a hat the boss is
// not wearing.

import type {
	CommunityGoalDefinition,
	MvmRobotDefinition,
} from "@renown/game-data";
import { robotById, SMISSMAS_ROBOT_HAT } from "@renown/game-data";

/** The hat's icon among a boss's nameplate art (CommunityBoss.badges). */
export const BOSS_HAT_BADGE = "festive/bmoc.webp";

/** Whether the stage can put a TF2 item on a robot's head. Not until the
 * stage wears items: the change that teaches it to turns this on, and the
 * hat, its icon and its line then all come back together. */
const STAGE_WEARS_ITEMS: boolean = false;

/** The classes TF2 cuts the hat for. A Tank and a Sentry Buster have no
 * head to put one on. */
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
	/** The line the lore gains while the boss wears it. */
	line: string;
	/** TF2's item models for the stage, in the cut for the robot's class. */
	models: readonly string[];
}

/** The hat this robot wears as a boss in the festive season, or null: no
 * hat outside the season, and none on a Tank or a Sentry Buster. */
export function bossHat(
	robot: MvmRobotDefinition | null | undefined,
	festive: boolean
): BossHat | null {
	if (!(STAGE_WEARS_ITEMS && festive && robot)) {
		return null;
	}
	if (robot.kind === "tank" || robot.id === "sentry-buster") {
		return null;
	}
	const cut = (robot.className ?? "").toLowerCase().replace("demoman", "demo");
	return HAT_CLASSES.has(cut)
		? {
				line: `It wears a ${SMISSMAS_ROBOT_HAT} for the occasion.`,
				models: [`player/items/all_class/xms_santa_hat_${cut}`],
			}
		: null;
}

/** The hat of a goal's boss, by the same rule. */
export function goalBossHat(
	definition: CommunityGoalDefinition,
	festive: boolean
): BossHat | null {
	return bossHat(robotById(definition.boss.robotId), festive);
}

/** A boss's nameplate art: the hat's icon only while the boss wears the
 * hat, the rest as they are. */
export function bossBadges(
	badges: readonly string[] | undefined,
	hat: BossHat | null
): readonly string[] {
	return (badges ?? []).filter((badge) => badge !== BOSS_HAT_BADGE || hat);
}

/** A boss's lore: its own lines, and the hat's while it wears one. */
export function bossLore(flavour: string, hat: BossHat | null): string {
	return hat ? `${flavour} ${hat.line}` : flavour;
}
