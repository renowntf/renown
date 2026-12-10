// The season's hat on a boss, TF2's B.M.O.C.: one answer for the three
// places it shows. The model on the boss's head (boss-stage.tsx), the hat
// icon by its name (boss-bar.tsx) and the line about it in its lore
// (goal-view.tsx) all ask here, so the page never names a hat the boss is
// not wearing.

import type {
	CommunityGoalDefinition,
	MvmRobotDefinition,
	MvmRobotLoadout,
	MvmRobotPreview,
} from "@renown/game-data";
import { robotById, SMISSMAS_ROBOT_HAT } from "@renown/game-data";

/** The hat's icon among a boss's nameplate art (CommunityBoss.badges). */
export const BOSS_HAT_BADGE = "festive/bmoc.webp";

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

/** A boss's nameplate art: the hat's icon first while the boss wears the
 * hat, listed or not (the weekly bosses list only their weapon), then the
 * rest as they are. */
export function bossBadges(
	badges: readonly string[] | undefined,
	hat: BossHat | null
): readonly string[] {
	const own = (badges ?? []).filter((badge) => badge !== BOSS_HAT_BADGE);
	return hat ? [BOSS_HAT_BADGE, ...own] : own;
}

/** A boss's lore: its own lines, and one about the hat while it wears it.
 * The line names the boss, since its own lines may end on something else. */
export function bossLore(
	boss: Pick<CommunityGoalDefinition["boss"], "flavour" | "name">,
	hat: BossHat | null
): string {
	return hat
		? `${boss.flavour} ${boss.name} wears a ${SMISSMAS_ROBOT_HAT} for the occasion.`
		: boss.flavour;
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

/** Whether every model of the hat went on. */
export function hatWorn(hat: BossHat, worn: ReadonlySet<string>): boolean {
	return hat.models.every((model) => worn.has(model));
}
