"use client";

// The per-board gate as this page sees it (game-data board-kinds.ts): one
// shared read of GET /api/renown/records/open, one word per kind of board
// data. Closed until the API says a kind has rows, so the server HTML and a
// page whose answer has not come yet carry no board, tab or link that leads
// to an empty one. Each kind comes back by itself with its first row.

import {
	type BoardKindId,
	type BoardKinds,
	type BoardPageId,
	boardKindsFrom,
	NO_BOARD_KINDS,
	pageOpen,
	RECORDS_GATE_PATH,
} from "@renown/game-data";

import {
	type SharedAnswer,
	sharedLoad,
	sharedRead,
	useShared,
	useSharedFailed,
} from "./shared-answer";

/** The gate's one read, shared by the whole page. */
export const gateRead = sharedRead(
	RECORDS_GATE_PATH,
	boardKindsFrom,
	NO_BOARD_KINDS
);

/** Each kind's word, and whether the API has answered yet. */
export function useBoardKinds(): SharedAnswer<BoardKinds> {
	return useShared(gateRead);
}

/** How far the gate is, for a page that shows nothing without it. */
export function useGateLoad() {
	const { answered } = useBoardKinds();
	return sharedLoad(gateRead, answered, useSharedFailed(gateRead));
}

/** True once the API says this kind has at least one row. */
export function useBoardOpen(kind: BoardKindId): boolean {
	return useBoardKinds().value[kind];
}

/** True once one of the page's kinds has rows (its ways in may show). */
export function usePageOpen(page: BoardPageId): boolean {
	return pageOpen(page, useBoardKinds().value);
}

/** Forgets the answer, so the next watch asks again (tests). */
export function forgetRecordsGateAnswer(): void {
	gateRead.forget();
}
