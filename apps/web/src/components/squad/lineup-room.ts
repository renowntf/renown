"use client";

// How large the squad lineup (squad-lineup.tsx) stands in its room: the
// column's width, the floor in front of the feet where the plates or the
// painted spots go, whether the names hang over the heads, and how much
// higher the ranks behind stand.

import type { RefObject } from "react";

import { useTallestPlate } from "./lineup-measure";
import {
	LINEUP_MIN_COLUMN,
	lobbyColumnCap,
	lobbyOneRow,
	lowLobby,
	ONE_ROW_LEAST_COLUMN,
	ONE_ROW_ROOM_PX,
} from "./lineup-rows";

/** The floor in front of each row, where the plates stand, in pixels: less
 * where the columns are narrow and the plates drop the class's name. */
const PLATE_BAND = {
	debrief: { compact: 128, full: 150 },
	party: { compact: 96, full: 116 },
} as const;
/** On the home lobby the names hang over the heads (lineup-heads.tsx), so
 * the floor in front of the feet holds only the painted spots. */
const HEAD_TAG_FLOOR = { compact: 48, full: 72 } as const;
/** Each rank behind stands this far over the name tags of the rank in
 * front, in pixels, so no tag covers a face. */
const HEAD_TAG_CLEARANCE = 12;
/** Under the tallest plate: the plates' bottom padding and a little air. */
const PLATE_CLEARANCE = 14;
/** From the top of that band to the mercs' feet. */
export const FEET_GAP = 8;
/** The widest a column gets, on the home lobby and elsewhere, and under
 * what width its plate goes compact. */
const COLUMN_MAX_PX = { hero: 230, heroTall: 420, single: 200 } as const;
/** On the home lobby, the room a merc cannot stand in: the plates' floor
 * under the feet and the party's strip over the heads, in pixels. */
const LOBBY_FLOOR_PX = 220;
/** With the names over the heads, that room is the floor of the painted
 * spots (80), the party's strip (66) and what a tag stands off a head: its
 * tail, a hat and the green "in the server" check on its corner (34). Your own tag's
 * height comes on top; before it is measured, this. */
const OVERHEAD_ROOM_PX = 180;
const YOUR_TAG_USUAL_PX = 88;
const COMPACT_UNDER_PX = 124;

/** The floor in front of each row, in pixels. With the names over the heads
 * (overhead), only the room the painted spots need. Else the plates stand
 * there: the usual band, or more, so the tallest plate never covers a merc's
 * legs. A low lobby with everyone in one row has no height to spare: there
 * the mercs stand right behind the tallest plate, so their heads show. */
export function floorBand(
	overhead: boolean,
	debrief: boolean,
	compact: boolean,
	tallest: number,
	oneRow = false
): number {
	const size = compact ? "compact" : "full";
	if (overhead) {
		return HEAD_TAG_FLOOR[size];
	}
	if (oneRow && tallest > 0) {
		return tallest + PLATE_CLEARANCE;
	}
	const usual = (debrief ? PLATE_BAND.debrief : PLATE_BAND.party)[size];
	return Math.max(usual, tallest > 0 ? tallest + PLATE_CLEARANCE : 0);
}

/** How much higher each rank behind stands for the name tags over the rank
 * in front, in pixels: nothing with the names on the floor, with one rank,
 * or before a tag is measured. */
function tagLift(overhead: boolean, ranks: number, tallest: number): number {
	return overhead && ranks > 1 && tallest > 0
		? tallest + HEAD_TAG_CLEARANCE
		: 0;
}

/**
 * How large the lineup stands in its room, and where the names go: the
 * column's width, the floor in front of the feet, and how much higher the
 * ranks behind stand.
 */
export function useLineupSizes({
	debrief,
	hero,
	perRow,
	platesKey,
	ranks,
	roomHeight,
	setRef,
	width,
}: {
	debrief: boolean;
	hero: boolean;
	/** How many stand in the front rank. */
	perRow: number;
	/** Changes when the plates or the tags do: who stands where. */
	platesKey: string;
	/** How many ranks stand. */
	ranks: number;
	/** How tall the room is, in pixels; 0 until it is measured. */
	roomHeight: number;
	setRef: RefObject<HTMLElement | null>;
	width: number;
}) {
	// The home lobby hangs each merc's name over their head, where it moves
	// with the head (lineup-heads.tsx). Elsewhere it is on the plate at their
	// feet, with the numbers of the run. So it is in a lobby too low to hold
	// you with a tag over your head (a phone, a narrow window, where the
	// sheet takes the height): there the mercs would have to stand at half
	// their size.
	const overhead = hero && !lowLobby(roomHeight);
	// A low, wide lobby has everyone in one row (lineup-rows.ts lobbyRanks):
	// there they stand as small as it takes for you to stand whole.
	const oneRow = hero && lobbyOneRow(width, roomHeight);
	const lowRoomPx = oneRow ? ONE_ROW_ROOM_PX : undefined;
	// The tallest plate; over the heads, the tallest name tag of the front
	// rank (yours aside: you stand taller than the rank behind anyway).
	const tallest = useTallestPlate(
		setRef,
		platesKey,
		overhead ? ".sq-head.is-front:not(.is-forward) .sq-tag" : ".sq-plate"
	);
	// Each rank behind stands that much higher, clear of those tags.
	const rankLiftPx = tagLift(overhead, ranks, tallest);
	// Your own tag: the room keeps its height free over your head.
	const yourTag = useTallestPlate(
		setRef,
		overhead ? platesKey : "",
		".sq-head.is-forward .sq-tag"
	);
	const lobbyFloorPx = overhead
		? OVERHEAD_ROOM_PX + (yourTag || YOUR_TAG_USUAL_PX)
		: LOBBY_FLOOR_PX;

	// On the home lobby a few mercs grow to fill a tall room, and get
	// smaller only as more join (lineup-rows.ts lobbyColumnCap).
	const maxColumnPx = hero
		? lobbyColumnCap(
				roomHeight,
				ranks,
				lobbyFloorPx + rankLiftPx * (ranks - 1),
				COLUMN_MAX_PX.hero,
				COLUMN_MAX_PX.heroTall,
				overhead ? lobbyFloorPx : lowRoomPx,
				oneRow ? ONE_ROW_LEAST_COLUMN : undefined
			)
		: COLUMN_MAX_PX.single;
	// A column is as wide as the row allows. Off the lobby it never goes under
	// LINEUP_MIN_COLUMN: the row gets wider than the room and scrolls.
	const fitPx =
		width > 0 ? Math.min(width / (perRow + 0.6), maxColumnPx) : maxColumnPx;
	const columnPx = hero ? fitPx : Math.max(LINEUP_MIN_COLUMN, fitPx);
	const compact = columnPx < COMPACT_UNDER_PX;
	const band = floorBand(overhead, debrief, compact, tallest, oneRow);
	return {
		band,
		columnPx,
		compact,
		maxColumnPx,
		overhead,
		rankLiftPx,
		// On the home lobby all of this is known only once the room is
		// measured in the browser: squad.css keeps the lineup out of sight
		// until then, so it does not jump into place (layout shift).
		sized: !hero || (width > 0 && roomHeight > 0),
	};
}
