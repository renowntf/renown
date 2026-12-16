import {
	TF_QUALITY_DECORATED,
	type TfClassId,
	type TfLoadout,
	type TfWornItem,
} from "@renown/game-data";

// A game server reports a decorated weapon without its war paint and wear
// (the plugin reads neither), so a class the merc played since the last Steam
// read showed "Decorated Weapon" with no paint name and no wear on its item
// card. The Steam read has both: this puts them back on the same weapon. The
// same class and position is looked up first; otherwise the one decorated
// copy of that weapon Steam knows, and nothing when Steam knows two painted
// differently (no guess).

type Classes = TfLoadout["classes"];

/** True for a decorated weapon that lacks its war paint or its wear. */
function needsPaint(item: TfWornItem): boolean {
	return (
		item.quality === TF_QUALITY_DECORATED &&
		(item.warPaint === undefined || item.wear === undefined)
	);
}

/** Steam's copy of this decorated weapon, or undefined when it is not sure. */
function steamCopyOf(
	steam: Classes,
	classId: TfClassId,
	item: TfWornItem
): TfWornItem | undefined {
	const painted = (worn: TfWornItem) =>
		worn.defindex === item.defindex &&
		worn.quality === TF_QUALITY_DECORATED &&
		worn.warPaint !== undefined;
	const same = steam[classId]?.find(
		(worn) => worn.position === item.position && painted(worn)
	);
	if (same) {
		return same;
	}
	const copies = Object.values(steam).flatMap((items) =>
		(items ?? []).filter(painted)
	);
	const [first] = copies;
	return first &&
		copies.every(
			(worn) => worn.warPaint === first.warPaint && worn.wear === first.wear
		)
		? first
		: undefined;
}

/** A game-reported class with each decorated weapon's war paint and wear
 * taken from the Steam read where the report lacks them. */
export function withSteamPaint(
	items: readonly TfWornItem[],
	classId: TfClassId,
	steam: Classes
): TfWornItem[] {
	return items.map((item) => {
		if (!needsPaint(item)) {
			return item;
		}
		const copy = steamCopyOf(steam, classId, item);
		if (!copy) {
			return item;
		}
		const filled: TfWornItem = { ...item };
		if (filled.warPaint === undefined && copy.warPaint !== undefined) {
			filled.warPaint = copy.warPaint;
		}
		if (filled.wear === undefined && copy.wear !== undefined) {
			filled.wear = copy.wear;
		}
		return filled;
	});
}
