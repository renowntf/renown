// The side of an Attack on Teufort mission in words (issue #177): for the
// tags (portal/aot-tags.tsx) and for lines of plain text, such as the
// "match found" notification.

import { AOT_SIDE_LABELS, type AotSide } from "@renown/game-data";

/** "AOT Defend": the two tags as one short line of text. */
export function aotSideText(side: AotSide): string {
	return `AOT ${AOT_SIDE_LABELS[side]}`;
}

/** "Attack on Teufort, Defend side": the tags for a screen reader. */
export function aotSideLabel(side: AotSide): string {
	return `Attack on Teufort, ${AOT_SIDE_LABELS[side]} side`;
}
