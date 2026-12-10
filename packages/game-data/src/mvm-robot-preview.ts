// The 3D preview of a robot: which of its items TF2 draws on it and where.
// mvm-robots.ts re-exports these for the stages and the asset lists.

import type {
	MvmRobotItem,
	MvmRobotLoadout,
	MvmRobotLoadoutVariant,
	MvmRobotPreview,
	MvmRobotWorn,
} from "./mvm-robot-loadout";
/** Robot models TF2 draws with nothing on them. The Sentry Buster is its own
 * bomb model with no hands: its popfile gives it the Ullapool Caber for the
 * blast, but no item of it is drawn, so a stage that drew the Caber left it
 * floating beside the bomb. */
const MODELS_WITHOUT_ITEMS: ReadonlySet<string> = new Set(["sentry_buster"]);

/** Whether TF2 draws a robot model's weapons and cosmetics on it. */
export function robotDrawsItems(model: string): boolean {
	return !MODELS_WITHOUT_ITEMS.has(model);
}

/** The item a robot with this loadout holds: the held slot's weapon, never
 * a worn one, and none on a model that draws no items. */
export function robotHeldItem(loadout: MvmRobotLoadout): MvmRobotItem | null {
	if (!(loadout.held && robotDrawsItems(loadout.model))) {
		return null;
	}
	return (
		loadout.items.find((item) => item.slot === loadout.held && !item.worn) ??
		null
	);
}

/**
 * The models TF2 draws on a robot with this loadout: the weapon in its hands
 * (when it has a model), every worn weapon and cosmetic, and the extra model
 * of every item it carries (a banner's backpack stays on while it holds its
 * rocket launcher). Weapons it is not holding stay away, as in game. A model
 * that draws no items (robotDrawsItems) wears nothing.
 */
export function robotWear(loadout: MvmRobotLoadout): MvmRobotWorn[] {
	if (!robotDrawsItems(loadout.model)) {
		return [];
	}
	const held = robotHeldItem(loadout);
	const out = new Map<string, MvmRobotWorn>();
	const put = (model: string | undefined, paint?: number, isHeld = false) => {
		if (model && !out.has(model)) {
			out.set(model, {
				...(isHeld ? { held: true as const } : {}),
				model,
				...(paint === undefined ? {} : { paint }),
			});
		}
	};
	put(held?.model, held?.paint, true);
	for (const item of loadout.items) {
		if (item.slot === "cosmetic" || item.worn) {
			put(item.model, item.paint);
		}
		put(item.extra, item.paint);
	}
	return [...out.values()];
}

/** The model paths of robotWear, for the asset lists and the checks. */
export function robotWearModels(loadout: MvmRobotLoadout): string[] {
	return robotWear(loadout).map((worn) => worn.model);
}

/** The preview of a robot's loadout. */
export function robotPreview(loadout: MvmRobotLoadout): MvmRobotPreview {
	return {
		...(loadout.headScale === undefined
			? {}
			: { headScale: loadout.headScale }),
		model: loadout.model,
		pose: loadout.pose,
		skin: loadout.skin,
		wear: robotWear(loadout),
	};
}

/** A robot as the roster gives its loadouts: the main one and the ones
 * some missions give it instead. */
export interface MvmRobotLoadouts {
	loadout: MvmRobotLoadout | null;
	loadoutVariants?: readonly MvmRobotLoadoutVariant[];
}

/**
 * The loadout a robot carries on one mission, by that mission's popfile:
 * the variant the mission sends, else the main loadout (the most common
 * template of its name). Without a mission, the main loadout. A mission
 * that sends a variant may send the main one too (the roster keeps no list
 * of the main loadout's missions), so the variant is the one known to come
 * there.
 */
export function robotLoadoutOn(
	robot: MvmRobotLoadouts,
	missionId?: string | null
): MvmRobotLoadout | null {
	const variant = missionId
		? robot.loadoutVariants?.find((each) =>
				each.missionIds.includes(missionId)
			)
		: undefined;
	return variant?.loadout ?? robot.loadout;
}

/** The weapon model a Festive weapon decorates, named as the robot loadouts
 * name models ("weapons/c_models/c_minigun/c_minigun"): TF2's Festive
 * weapons are their stock weapon's model with lights attached, or a copy of
 * it named _xmas (the Festive Grenade Launcher). */
export function festiveBaseModel(model: string): string {
	return model
		.replace(/^models\//, "")
		.replace(/\.mdl$/, "")
		.replace(/_xmas$/, "");
}

/**
 * The Festive weapon a robot with this loadout carries while it snows: the
 * one of `festive` (each by its TF2 model) that decorates the weapon in its
 * hands, or null when there is none (a Demoknight's Eyelander, a
 * Heavyweight Champ's gloves, a Sentry Buster's nothing).
 */
export function robotFestiveWeapon<T extends { model: string }>(
	loadout: MvmRobotLoadout | null,
	festive: readonly T[]
): T | null {
	const held = loadout ? robotHeldItem(loadout)?.model : undefined;
	return held
		? (festive.find((each) => festiveBaseModel(each.model) === held) ?? null)
		: null;
}
