// The Stats and Records gate (CEO decision, 7 Dec 2026), board by board since
// 8 Dec: a board shows only once a game server has reported a row for it, and
// a page only while one of its boards has rows (board-kinds.ts). Until then
// renown.tf has no empty board and no link to it, and the page's address
// answers 404. The API decides (GET RECORDS_GATE_PATH answers { open, kinds }),
// and every reader on the site goes through the helpers below, so each board
// comes back by itself the moment its first row is stored.

import {
	BOARD_KIND_IDS,
	type BoardKindId,
	type BoardKinds,
	NO_BOARD_KINDS,
} from "./board-kinds";

/** The API's answer: one word per kind, and open while any page is open. */
export interface RecordsGateAnswer {
	kinds: BoardKinds;
	open: boolean;
}

/** Where the API answers the gate. Public and safe to cache briefly. */
export const RECORDS_GATE_PATH = "/api/renown/records/open";

/** How long a gate or picker answer is kept: by the API, the site's server
 *  and the browser alike, so the first row of a board shows within it. */
export const BOARD_GATE_KEEP_MS = 30_000;

function field(answer: unknown, key: string): unknown {
	return typeof answer === "object" && answer !== null
		? (answer as Record<string, unknown>)[key]
		: undefined;
}

/** Each kind's word from an API answer, closed unless it says true. */
export function boardKindsFrom(answer: unknown): BoardKinds {
	const kinds = field(answer, "kinds");
	if (typeof kinds !== "object" || kinds === null) {
		return NO_BOARD_KINDS;
	}
	return Object.fromEntries(
		BOARD_KIND_IDS.map((id) => [
			id,
			(kinds as Record<string, unknown>)[id] === true,
		])
	) as Record<BoardKindId, boolean>;
}

const GATED_ROOTS = ["/records"] as const;

/** True for a site address of the boards: /records and everything under it
 * (pages and their share images alike). /stats is no board page since
 * 12 Dec 2026, it opens the merc's own page under /records/player. */
export function isRecordsPath(pathname: string): boolean {
	return GATED_ROOTS.some(
		(root) => pathname === root || pathname.startsWith(`${root}/`)
	);
}
