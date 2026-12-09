// What a Mann vs. Machine robot carries, as its popfile template gives it
// (tools/robot-loadout.ts reads it out of TF2's files into the roster), and
// what the 3D preview draws of it: the robot model, the weapon in its hands
// posed in that weapon's stand pose, and everything it wears, in BLU
// (robotPreview in mvm-robots.ts).

/** One item a robot carries, as TF2 gives it from its popfile template. */
export interface MvmRobotItem {
	/** The stand pose it is held in (items_game's anim_slot), when that is
	 * not its slot. */
	anim?: string;
	/** A second model that comes with it (TF2's extra_wearable: a sheath,
	 * a quiver, a banner's backpack), drawn with it. */
	extra?: string;
	/** A cosmetic in TF2's head slot (a hat), which another hat replaces. */
	head?: true;
	/** TF2's definition index, as the merc loadout's item catalog has it. */
	id: number;
	/** The model the class wears or holds, under models/ without .mdl, as
	 * /assets/renown/tf/models/<model>.glb serves it: its style's model when
	 * the template sets one. None for a weapon TF2 draws no model for (the
	 * Heavy's Fists). */
	model?: string;
	/** The paint the template's ItemAttributes give it ("set item tint RGB"),
	 * as 0xRRGGBB. */
	paint?: number;
	/** primary, secondary, melee, pda, pda2, building, or cosmetic. */
	slot: string;
	/** The style the template's ItemAttributes give it ("item style
	 * override"); none wears the item's first style. */
	style?: number;
	/** A weapon worn rather than held: a shield, boots, the Razorback. */
	worn?: true;
}

/** What a robot carries and how it stands, from its popfile template with
 * every Template it builds on. */
export interface MvmRobotLoadout {
	/** The CharacterAttributes "head scale" (the Bowman Rapid Fire's small
	 * head, the Giant Jumping Sandman's big one), when it sets one. */
	headScale?: number;
	/** The slot of the weapon in its hands; null when it holds nothing. */
	held: string | null;
	/** Every item: the class's stock weapons, then each Item line in the
	 * slot it replaces. */
	items: readonly MvmRobotItem[];
	/** The robot model, /assets/renown/robots/models/<model>.glb. */
	model: string;
	/** The stand pose of the weapon in its hands (its anim slot). */
	pose: string | null;
	/** The slot its WeaponRestrictions keep it to (MeleeOnly is "melee"),
	 * when the template sets one. */
	restriction?: string;
	/** The popfile's Scale, when it sets one. */
	scale?: number;
	/** Robots are always BLU. */
	skin: "blu";
}

/** A loadout some missions give the robot instead of its usual one. */
export interface MvmRobotLoadoutVariant {
	loadout: MvmRobotLoadout;
	missionIds: readonly string[];
}

/** One model the preview puts on a robot. */
export interface MvmRobotWorn {
	/** The weapon in its hands. */
	held?: true;
	/** Under models/ without .mdl. */
	model: string;
	/** 0xRRGGBB, for a painted item. */
	paint?: number;
}

/** What the 3D preview draws for a robot. */
export interface MvmRobotPreview {
	/** The head bone's scale, when the template changes it. */
	headScale?: number;
	/** The robot model's name (robots/models/<model>.glb). */
	model: string;
	/** The stand pose to stand it in; null plays the model's own clip. */
	pose: string | null;
	skin: "blu";
	/** Item models bonemerged onto it: the weapon in its hands first, then
	 * what it wears. */
	wear: readonly MvmRobotWorn[];
}
