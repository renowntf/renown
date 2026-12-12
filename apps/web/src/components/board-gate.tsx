"use client";

// The per-board gate's three helpers for every screen (game-data
// board-kinds.ts). Every board, every way in to a board and every board page
// goes through one of them; a source scan (board-gate.test.tsx) fails on a
// board or a link to one that skips them.
//   <Board kind rows>   a board, left out whole while it has no rows
//   useWayIn(href)      a tab, link, pick or share to a board: shown or not
//   useAddressClosed    a board page that is known closed (the portal then
//                       ends on the not-found page, as the server would)

import {
	type BoardKindId,
	boardPathOpen,
	boardPlaceOf,
	boardShown,
	mapHasRuns,
	missionHasTime,
	pageOpen,
	type RowsOf,
} from "@renown/game-data";
import type { ReactNode } from "react";

import {
	indexRead,
	levelPicksRead,
	mapsRead,
	useMercPageMissing,
	useMercPages,
} from "./board-entities-store";
import { useBoardKinds } from "./records-gate-store";
import { useShared } from "./shared-answer";

/** True while the kind has rows and the board's own rows are known and many. */
export function useBoardShown(kind: BoardKindId, rows: RowsOf): boolean {
	return boardShown(useBoardKinds().value, kind, rows);
}

/** The same test for many boards at once (a picker's options, a row of
 *  panels): `shown(kind, rows)` for each. */
export function useBoardsShown(): (kind: BoardKindId, rows: RowsOf) => boolean {
	const kinds = useBoardKinds().value;
	return (kind, rows) => boardShown(kinds, kind, rows);
}

/** A board: rendered only while its kind and its own rows have rows; with
 *  none, still loading or failed, nothing at all (no heading, no rule). */
export function Board({
	children,
	kind,
	rows,
}: {
	children: ReactNode;
	kind: BoardKindId;
	rows: RowsOf;
}) {
	return useBoardShown(kind, rows) ? children : null;
}

/** Where an address's path ends: its query or its hash. */
const PATH_END = /[?#]/;

function placeOf(href: string | null) {
	return href ? boardPlaceOf(href.split(PATH_END)[0] ?? "") : null;
}

/** True when a way in to `href` may show: any address that is no board page,
 *  or a board page that is open, its map, mission or merc included. Null is
 *  no way in. */
export function useWayIn(href: string | null): boolean {
	const place = placeOf(href);
	const kinds = useBoardKinds().value;
	const maps = useShared(place?.page === "recordsMap" ? mapsRead : null);
	// The missions with a time, and the season's (a link to its ranking).
	const index = useShared(
		place?.page === "recordsMission" ||
			(place?.page === "records" && href?.includes("period="))
			? indexRead
			: null
	);
	const levels = useShared(
		place?.page === "records" && href?.includes("board=")
			? levelPicksRead
			: null
	);
	const mercs = useMercPages(
		place?.page === "recordsPlayer" && place.entity ? [place.entity] : []
	);
	return (
		href !== null &&
		boardPathOpen(href, {
			index: index.value,
			kinds,
			levels: levels.answered ? levels.value : null,
			maps: maps.value,
			mercs,
		})
	);
}

/**
 * True once the address is known to be a closed board page: the gate has
 * answered and none of its kinds has rows, or its map, mission or merc is
 * known to have none. Unknown is not closed: the server already decided.
 */
export function useAddressClosed(href: string): boolean {
	const place = placeOf(href);
	const gate = useBoardKinds();
	const maps = useShared(place?.page === "recordsMap" ? mapsRead : null);
	const index = useShared(place?.page === "recordsMission" ? indexRead : null);
	const mercMissing = useMercPageMissing(
		place?.page === "recordsPlayer" ? place.entity : null
	);
	if (!(place && gate.answered)) {
		return false;
	}
	if (!pageOpen(place.page, gate.value)) {
		return true;
	}
	const id = place.entity ?? "";
	switch (place.page) {
		case "recordsMap":
			return maps.answered && !mapHasRuns(maps.value, id);
		case "recordsMission":
			return index.answered && !missionHasTime(index.value, id);
		case "recordsPlayer":
			return mercMissing;
		default:
			return false;
	}
}
