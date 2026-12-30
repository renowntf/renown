// What the squad lineup's stage stands up (squad-lineup.tsx): one figure per
// merc, in their place, class and loadout. No markup and no three.js here, so
// it can be tested on its own (lineup-figures.test.ts).

import type { TfLoadout } from "@renown/game-data";

import type { CosmeticLoadout } from "../cosmetics/types";
import type { Column } from "./lineup-columns";
import type { LineupPlace } from "./lineup-rows";
import type { StageFigure } from "./lineup-stage-kit";

/**
 * The figures of the lineup's mercs; an open slot stands nobody. A merc with
 * no class yet stands as the class of their column (lineup-columns.ts), in
 * full colour and dressed from that class's loadout; their tag and plate
 * still name no class.
 */
export function stageFigures(
	columns: readonly Column[],
	places: readonly (LineupPlace | undefined)[],
	{
		celebrate,
		forwardKey,
		heroScale,
		loadouts,
		looks,
	}: {
		/** A won run: the merc in front plays the proud pose. */
		celebrate: boolean;
		/** The merc a step forward, if any. */
		forwardKey: string | null;
		/** How much taller the merc in front stands: 1 off the home lobby. */
		heroScale: number;
		loadouts: ReadonlyMap<string, TfLoadout>;
		/** The mercs' public looks, for the pose each stands in. */
		looks?: ReadonlyMap<string, CosmeticLoadout>;
	}
): StageFigure[] {
	return columns.flatMap((column, index) => {
		const place = places[index];
		if (column.kind !== "merc" || !place) {
			return [];
		}
		const { key, steamId } = column.merc;
		const forward = key === forwardKey;
		const classId = column.shape;
		return [
			{
				classId,
				column: index,
				forward,
				loadout: (steamId && loadouts.get(steamId)?.classes[classId]) || [],
				nudge: place.nudge,
				pose: celebrate && forward ? "proud" : "idle",
				poseId: steamId ? looks?.get(steamId)?.pose : undefined,
				row: place.rank,
				rowSize: place.size,
				scale: forward ? heroScale : 1,
				spot: place.spot,
			},
		];
	});
}
