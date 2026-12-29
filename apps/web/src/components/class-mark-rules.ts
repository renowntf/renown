// Which picture stands for a class (class-mark.tsx): TF2's scoreboard icon at
// the smallest sizes, Renown's own portrait at any size above. Issue #155.

import { aotMissionSide } from "@renown/game-data";

import { CLASS_ICON_URLS } from "./portal/shared";

export type ClassTeam = "blu" | "red";

/** Up to this many pixels a class is its icon; above, its portrait. */
export const CLASS_ICON_MAX = 24;
/** The small portrait file is 128 px: sharp up to here on a 2x screen. */
const SMALL_PORTRAIT_MAX = 64;

export interface ClassPicture {
	kind: "icon" | "portrait";
	src: string;
}

export function classPicture(
	classId: string,
	size: number,
	team: ClassTeam = "red"
): ClassPicture | null {
	const icon = CLASS_ICON_URLS[classId];
	if (!icon) {
		return null;
	}
	if (size <= CLASS_ICON_MAX) {
		return { kind: "icon", src: icon };
	}
	const file = size <= SMALL_PORTRAIT_MAX ? 128 : 512;
	return {
		kind: "portrait",
		src: `/assets/renown/portraits/${classId}-${team}-${file}.webp`,
	};
}

/** The colour the mercs wear in a match: BLU on an Attack on Teufort Attack
 * mission, RED in every other. */
export function mercTeam(match: {
	aotSide?: unknown;
	mapId: string;
}): ClassTeam {
	return aotMissionSide(match) === "attack" ? "blu" : "red";
}