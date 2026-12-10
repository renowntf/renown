// The proxy's half of the per-board gate (game-data board-kinds.ts): a board
// page whose boards are all empty (or whose map, mission, merc or run has no
// rows) is rewritten to an address no route answers, so Next sends its real
// 404 with the site's not-found page. The same goes for its share image and
// for any other address under /stats or /records. Once a row exists the same
// request passes through, with no deploy.

import {
	type BoardPlace,
	boardPlaceOf,
	isRecordsPath,
} from "@renown/game-data";
import { NextResponse } from "next/server";

/** No route lives here, so a rewrite to it is a real 404. */
export const RECORDS_CLOSED_PATH = "/_records-closed";

/** What the gate reads of a request (a NextRequest has both). */
interface GateRequest {
	nextUrl: { pathname: string };
	url: string;
}

/** Wraps the other proxy work: board addresses are decided here, the rest go on. */
export function recordsProxy<R extends GateRequest, T>(
	isOpen: (place: BoardPlace) => Promise<boolean>,
	rest: (request: R) => Promise<T>
): (request: R) => Promise<T | Response> {
	return async (request) => {
		const { pathname } = request.nextUrl;
		if (!isRecordsPath(pathname)) {
			return rest(request);
		}
		const place = boardPlaceOf(pathname);
		if (place && (await isOpen(place))) {
			return NextResponse.next();
		}
		return NextResponse.rewrite(new URL(RECORDS_CLOSED_PATH, request.url));
	};
}
