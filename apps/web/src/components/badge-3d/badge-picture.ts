// The flat pictures of TF2's Casual badge, drawn from the same model as the
// live one (tools/tf-badges/render.ts): one sheet per skin, 5 by 5 cells for
// its 25 levels, and one picture of each season grade at its top level.

import { casualBadge } from "@renown/game-data";
import type { CSSProperties } from "react";

const SHEET_SIDE = 5;
const SKIN_LEVELS = SHEET_SIDE * SHEET_SIDE;
/** The grades drawn alone, by their top level: 25, 50, 75 and 100. */
const TOP_GRADE_LEVEL = 100;

/** A level's cell on its sheet, as the variables rank-badge.css reads. */
export function badgePicture(level: number): CSSProperties {
	const { level: at, skin } = casualBadge(level);
	const cell = (at - 1) % SKIN_LEVELS;
	const step = 100 / (SHEET_SIDE - 1);
	return {
		"--rb-sheet": `url("/assets/tf2/badges/${skin}.webp")`,
		"--rb-x": `${(cell % SHEET_SIDE) * step}%`,
		"--rb-y": `${Math.floor(cell / SHEET_SIDE) * step}%`,
	} as CSSProperties;
}

/** The picture of a season grade: its badge with every part on. */
export function gradeBadge(level: number): string {
	const { skin } = casualBadge(Math.min(TOP_GRADE_LEVEL, level));
	return `/assets/tf2/badges/level-${(skin + 1) * SKIN_LEVELS}.webp`;
}
