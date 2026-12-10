// The 3D preview of a robot: which of its items TF2 draws on it and where.
// mvm-robots.ts re-exports these for the stages and the asset lists.

import type {
	MvmRobotItem,
	MvmRobotLoadout,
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
