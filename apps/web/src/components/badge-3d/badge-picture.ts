// The flat pictures of TF2's Casual badge, drawn from the same model as the
// live one (tools/tf-badges/render.ts): the 25 levels of a skin in five strips
// of five, so a page fetches a strip and not the whole skin, and one picture of
// each season grade at its top level.

import { casualBadge } from "@renown/game-data";
import type { CSSProperties } from "react";

const STRIP_LEVELS = 5;
const SKIN_LEVELS = STRIP_LEVELS * STRIP_LEVELS;
/** The grades drawn alone, by their top level: 25, 50, 75 and 100. */
const TOP_GRADE_LEVEL = 100;

/** A level's cell on its strip, as the variables rank-badge.css reads. */
export function badgePicture(level: number): CSSProperties {
	const { level: at, skin } = casualBadge(level);
	const cell = (at - 1) % SKIN_LEVELS;
	const strip = Math.floor(cell / STRIP_LEVELS);
	const step = 100 / (STRIP_LEVELS - 1);
	return {
		"--rb-strip": `url("/assets/tf2/badges/${skin}-${strip}.webp")`,
		"--rb-x": `${(cell % STRIP_LEVELS) * step}%`,
	} as CSSProperties;
}

/** The picture of a season grade: its badge with every part on. */
export function gradeBadge(level: number): string {
	const { skin } = casualBadge(Math.min(TOP_GRADE_LEVEL, level));
	return `/assets/tf2/badges/level-${(skin + 1) * SKIN_LEVELS}.webp`;
}
