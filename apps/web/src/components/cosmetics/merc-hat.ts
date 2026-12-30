// The merc on a profile card wears the hat of the player's Renown look over
// their own TF2 loadout. Pure: numbers in, a loadout out.

import {
	catalogHat,
	sortByPosition,
	type TfClassLoadout,
} from "@renown/game-data";

import type { ClassCatalog } from "@/lib/tf-stage-renown/catalog";

import type { MercLook } from "./types";

/**
 * The loadout with the look's Catalog hat, in its paint, in place of the TF2
 * hats. A hat of another class, or one the class's TF2 catalog does not have,
 * leaves the TF2 hats on. With `drawnEffect` the card already draws the
 * Unusual effect of the look, so the TF2 hats bring none of their own.
 */
export function mercLoadout(
	own: TfClassLoadout,
	look: Pick<MercLook, "classId" | "hat" | "paint">,
	catalog: ClassCatalog | null,
	drawnEffect: boolean
): TfClassLoadout {
	const items = drawnEffect
		? own.map(({ effect: _effect, ...item }) => item)
		: [...own];
	const hat = catalogHat(look.hat, look.paint);
	const fits =
		hat &&
		catalog?.items[String(hat.defindex)] &&
		(hat.classes.length === 0 || hat.classes.includes(look.classId));
	if (!(hat && fits)) {
		return items;
	}
	const bare = items.filter(
		({ defindex, position }) =>
			position !== "head" && !catalog.items[String(defindex)]?.b?.hat
	);
	const [paint, paintBlu] = hat.paint ?? [];
	return sortByPosition([
		...bare,
		{
			defindex: hat.defindex,
			position: "head",
			quality: hat.quality,
			...(paint === undefined ? {} : { paint }),
			...(paintBlu === undefined ? {} : { paintBlu }),
		},
	]);
}
