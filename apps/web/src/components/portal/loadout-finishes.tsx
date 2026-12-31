"use client";

// The Renown finishes of the Loadout's weapon boxes. A box whose class and
// slot the merc owns an Australium weapon for gets a button; it opens the
// sheet with each of those weapons (loadout-finish-dialog.tsx).

import { dressSheens, type TfClassLoadout } from "@renown/game-data";

import { type CosmeticItem, wornId } from "../cosmetics/types";
import { useCosmeticCatalog, useMyCosmetics } from "../cosmetics/use-cosmetics";
import { useOneSheet } from "../use-one-sheet";
import {
	finishesFor,
	finishWord,
	type WeaponFinish,
} from "./loadout-finishes-rules";
import type { WeaponBox } from "./loadout-rules";
import { type SheenBox, sheenBoxFor, sheenWord } from "./loadout-sheen-rules";
import type { LoadoutClass } from "./loadout-view-data";

const NONE: readonly WeaponFinish[] = [];

/** The finishes owned for a box, and the box whose sheet is open. `worn` is
 * what the class has equipped in TF2, null while that is not known. */
export function useWeaponFinishes(
	authenticated: boolean,
	classId: LoadoutClass,
	worn: TfClassLoadout | null
) {
	const catalogAnswer = useCosmeticCatalog();
	const { answer, setSheen, wear } = useMyCosmetics(authenticated);
	const boxes = useOneSheet<WeaponBox>();
	const catalog = catalogAnswer.status === "ready" ? catalogAnswer.data : null;
	const me = answer.status === "ready" ? answer.data : null;
	const sheenId = me ? wornId(me.equipped, "sheen") : undefined;
	return {
		...boxes,
		/** The class's items with the merc's Renown sheens on, for the merc in
		 * 3D. The boxes keep the TF2 items as they are. */
		dress: (items: TfClassLoadout): TfClassLoadout =>
			me
				? dressSheens(classId, items, {
						sheen: sheenId,
						weaponSheens: me.weaponSheens,
					})
				: items,
		finishes: (box: WeaponBox) =>
			catalog && me ? finishesFor(catalog, me, classId, box) : NONE,
		setSheen,
		sheen: catalog?.find((item) => item.id === sheenId),
		sheenBox: (box: WeaponBox) =>
			catalog && me ? sheenBoxFor(catalog, me, classId, box, worn) : null,
		wear,
	};
}

/** A box's button; nothing when the merc owns no finish and no sheen for it.
 * It says whether the gold is on, or without a gold weapon the sheen. */
export function FinishButton({
	box,
	finishes,
	onOpen,
	sheen,
	sheenBox,
}: {
	box: WeaponBox;
	finishes: readonly WeaponFinish[];
	onOpen: (box: WeaponBox) => void;
	/** The sheen worn on every weapon. */
	sheen: CosmeticItem | undefined;
	sheenBox: SheenBox | null;
}) {
	const gold = finishes.length > 0;
	if (!(gold || sheenBox)) {
		return null;
	}
	const sheenOn = Boolean(sheenBox?.picked ?? sheen);
	const word = gold ? finishWord(finishes) : sheenWord(sheenOn);
	return (
		<button
			aria-haspopup="dialog"
			aria-label={`${word}. Pick the Renown finish of your ${box.label.toLowerCase()} weapon`}
			className="ld-item__finish"
			data-finish={gold ? "gold" : "sheen"}
			data-on={gold ? finishes.some((finish) => finish.worn) : sheenOn}
			data-sound="panel-open"
			onClick={() => onOpen(box)}
			type="button"
		>
			{word}
		</button>
	);
}
