// Which killstreak sheens one weapon box of the Loadout can wear, with no
// React. A sheen in the sheen slot is on every weapon; a merc can also put
// an owned one on a single weapon, which wins there. The weapon is the one
// the box shows: the merc's own TF2 item, or the class's stock. The rules of
// which weapons take a sheen are the server's own (game-data
// weapon-sheens.ts), so the site never offers a pick the server refuses.

import {
	isStockWeapon,
	STOCK_ITEMS,
	sheenNumber,
	TF_SHEENS,
	type Tf2Weapon,
	type TfClassId,
	type TfClassLoadout,
	takesSheen,
	weaponForDefindex,
	weaponInHands,
} from "@renown/game-data";

import type { CosmeticItem, CosmeticsMe } from "../cosmetics/types";
import type { WeaponBox } from "./loadout-rules";

/** What a weapon box can do with sheens. */
export interface SheenBox {
	/** The owned sheens, in catalog order. */
	options: readonly CosmeticItem[];
	/** The item id picked for this weapon; undefined while it follows the
	 * sheen slot. */
	picked: string | undefined;
	/** The weapon the pick is kept for. */
	weapon: Tf2Weapon;
}

/** The stock weapon of a box, where a sheen can go on it. */
function stockOf(
	classId: TfClassId,
	position: WeaponBox["tf"]
): Tf2Weapon | undefined {
	const slots: Readonly<Partial<Record<string, number>>> = STOCK_ITEMS[classId];
	const defindex = slots[position];
	return defindex === undefined ? undefined : weaponForDefindex(defindex);
}

/**
 * The sheens one box offers; null when there is nothing to pick: no sheen
 * owned, a weapon that takes none, or a TF2 item with a killstreak kit of
 * its own, which Renown never covers.
 */
export function sheenBoxFor(
	catalog: readonly CosmeticItem[],
	me: Pick<CosmeticsMe, "owned" | "weaponSheens">,
	classId: TfClassId,
	box: Pick<WeaponBox, "tf">,
	worn: TfClassLoadout | null
): SheenBox | null {
	const options = catalog.filter(
		(item) =>
			item.kind === "sheen" &&
			sheenNumber(item.id) !== undefined &&
			me.owned.includes(item.id)
	);
	const item = worn?.find((entry) => entry.position === box.tf);
	const weapon = item
		? weaponInHands(classId, item.defindex)
		: stockOf(classId, box.tf);
	if (
		options.length === 0 ||
		item?.killstreak ||
		!(weapon && takesSheen(weapon))
	) {
		return null;
	}
	const picked = me.weaponSheens[weapon.id];
	return {
		options,
		picked: options.some((option) => option.id === picked) ? picked : undefined,
		weapon,
	};
}

/** A sheen's own name, without its kind: "Mean Green". */
export function sheenName(item: Pick<CosmeticItem, "name" | "sheen">): string {
	return TF_SHEENS[item.sheen ?? 0] ?? item.name;
}

/** The words on the button of a box that has a sheen to pick and no gold. */
export function sheenWord(on: boolean): string {
	return on ? "Sheen: on" : "Sheen: off";
}

/** A public loadout's items without the stock weapons the server added to
 * show a sheen on: those are nobody's TF2 items. */
export function ownItems(worn: TfClassLoadout): TfClassLoadout {
	return worn.filter((item) => {
		const weapon = weaponForDefindex(item.defindex);
		return !(
			item.quality === 0 &&
			item.renownSheen &&
			weapon &&
			isStockWeapon(weapon)
		);
	});
}
