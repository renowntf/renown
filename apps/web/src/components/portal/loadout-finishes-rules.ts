// Which Renown finishes a weapon box of the Loadout can wear, with no React:
// the Australium weapons the merc owns for that class and slot. A sheen goes
// on every weapon at once, so it is not a box's own finish.

import { type TfClassId, weaponById } from "@renown/game-data";

import {
	type CosmeticItem,
	type CosmeticsMe,
	wearsItem,
} from "../cosmetics/types";
import type { WeaponBox } from "./loadout-rules";
import { fitsClass } from "./locker-view-items";

export interface WeaponFinish {
	item: CosmeticItem;
	/** False once the merc took it off: their TF2 item shows as it is. */
	worn: boolean;
}

/** The Australium weapons owned for one box of a class, in catalog order. */
export function finishesFor(
	catalog: readonly CosmeticItem[],
	me: Pick<CosmeticsMe, "equipped" | "owned" | "weaponsOff">,
	classId: TfClassId,
	box: Pick<WeaponBox, "token">
): WeaponFinish[] {
	return catalog
		.filter(
			(item) =>
				item.kind === "australium" &&
				item.weapon !== undefined &&
				weaponById(item.weapon)?.slot === box.token &&
				fitsClass(item, classId) &&
				me.owned.includes(item.id)
		)
		.map((item) => ({ item, worn: wearsItem(me, item) }));
}

/** The words on a box's button: whether any of its finishes is on. */
export function finishWord(finishes: readonly WeaponFinish[]): string {
	return finishes.some((finish) => finish.worn) ? "Gold: on" : "Gold: off";
}
