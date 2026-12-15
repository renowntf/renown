// The Records gate in the mock API (see dev-mock-api.ts and the API's
// routes/records-gate.ts). EXAMPLE DATA ONLY.
//
//   MOCK_RECORDS=open    every kind of board has rows, so every view of
//                        /records shows (the boards read the mock timer, stats
//                        and level answers)
//   unset or closed      no board has rows: only the maps show, as on a
//                        new API

import {
	anyPageOpen,
	BOARD_KIND_IDS,
	type BoardKinds,
	NO_BOARD_KINDS,
	RECORDS_GATE_PATH,
} from "../packages/game-data/src/index";

import { type MockAnswer, ok } from "./dev-mock/answer";

const open = process.env.MOCK_RECORDS === "open";

/** `GET /api/renown/records/open`: one word per kind of board. */
export function handleMockRecordsGate(request: Request): MockAnswer | null {
	if (new URL(request.url).pathname !== RECORDS_GATE_PATH) {
		return null;
	}
	const kinds: BoardKinds = open
		? (Object.fromEntries(
				BOARD_KIND_IDS.map((id) => [id, true])
			) as unknown as BoardKinds)
		: NO_BOARD_KINDS;
	return ok({ kinds, open: anyPageOpen(kinds) });
}
