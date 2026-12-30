// The Records gate in the mock API (see dev-mock-api.ts and the API's
// routes/records-gate.ts). EXAMPLE DATA ONLY.
//
//   MOCK_RECORDS=open    every kind of board has rows, so every view of
//                        /records shows (the boards read the mock timer, stats
//                        and level answers)
//   unset or closed      no board has rows: only the maps show, as on a
//                        new API
//
// The boards of one mission track that hold a time are read off the example
// runs of the mock timer: without that answer a mission's page stays empty.

import {
	anyPageOpen,
	BOARD_KIND_IDS,
	BOARD_PICKS_PATH,
	type BoardKinds,
	type BoardPicksAnswer,
	isTimerTrack,
	MERC_PAGES_PATH,
	type MercPagesAnswer,
	NO_BOARD_KINDS,
	RECORDS_GATE_PATH,
	TIMER_ALL_TIME,
	TIMER_CATEGORIES,
} from "../packages/game-data/src/index";

import { type MockAnswer, ok } from "./dev-mock/answer";
import { boardOf, playerAnswer } from "./dev-mock-timer-boards";
import { SEASON_ID } from "./dev-mock-timer-runs";

const open = process.env.MOCK_RECORDS === "open";

/** The squad sizes and periods of a mission track with an example run. */
function boardPicks(params: URLSearchParams): BoardPicksAnswer {
	const missionId = params.get("missionId") ?? "";
	const asked = params.get("track");
	const track = isTimerTrack(asked) ? asked : "mission";
	return {
		boards: [TIMER_ALL_TIME, SEASON_ID].flatMap((period) =>
			TIMER_CATEGORIES.filter(
				(category) =>
					(boardOf(missionId, track, category, period)?.rows.length ?? 0) > 0
			).map((category) => ({ category, period }))
		),
	};
}

/** The asked mercs with an example run: without that answer the address of a
 *  merc's profile ends on the not-found page. */
function mercPages(params: URLSearchParams): MercPagesAnswer {
	const ids = (params.get("ids") ?? "").split(",").filter(Boolean);
	return { mercs: ids.filter((id) => playerAnswer(id) !== null) };
}

/** `GET /api/renown/records/open`: one word per kind of board,
 *  `GET /api/renown/records/board-picks`: the boards of a mission track, and
 *  `GET /api/renown/records/mercs`: the mercs with a profile. */
export function handleMockRecordsGate(request: Request): MockAnswer | null {
	const { pathname, searchParams } = new URL(request.url);
	if (pathname === BOARD_PICKS_PATH) {
		return ok(boardPicks(searchParams));
	}
	if (pathname === MERC_PAGES_PATH) {
		return ok(mercPages(searchParams));
	}
	if (pathname !== RECORDS_GATE_PATH) {
		return null;
	}
	const kinds: BoardKinds = open
		? (Object.fromEntries(
				BOARD_KIND_IDS.map((id) => [id, true])
			) as unknown as BoardKinds)
		: NO_BOARD_KINDS;
	return ok({ kinds, open: anyPageOpen(kinds) });
}
