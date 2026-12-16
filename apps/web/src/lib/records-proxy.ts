// The proxy's half of the per-board gate (game-data board-kinds.ts): a board
// page whose boards are all empty (or whose map, mission, merc or run has no
// rows) is rewritten to an address no route answers, so Next sends its real
// 404 with the site's not-found page. The same goes for its share image and
// for any other address under /records. Once a row exists the same request
// passes through, with no deploy. The map wall (/records/map) is the one
// exception: closed while the hub is open, it sends to the hub, so the old
// /stats#maps links land on Records rather than a 404. A made-up map or
// mission is no page at all, so it stays a 404 (#17).

import {
	type BoardPlace,
	boardPlaceOf,
	findMapById,
	isRecordsPath,
} from "@renown/game-data";
import { NextResponse } from "next/server";

import { missionByTimerId } from "./share-data";

/** No route lives here, so a rewrite to it is a real 404. */
export const RECORDS_CLOSED_PATH = "/_records-closed";

/** Where a closed map wall sends while the hub has rows. */
const RECORDS_HUB_PATH = "/records";

/** What the gate reads of a request (a NextRequest has both). */
interface GateRequest {
	nextUrl: { pathname: string };
	url: string;
}

/** Closed board pages that send to the open hub instead of a 404. */
const REDIRECTED_TO_HUB: ReadonlySet<BoardPlace["page"]> = new Set([
	"recordsMaps",
	"recordsMap",
	"recordsMission",
]);

/** The map wall, or a map or mission the game knows: one that may still
 *  get a run, so it sends to the hub rather than a 404. */
function waitsForRuns(place: BoardPlace): boolean {
	if (!REDIRECTED_TO_HUB.has(place.page)) {
		return false;
	}
	if (place.entity === null) {
		return true;
	}
	return place.page === "recordsMap"
		? findMapById(place.entity) !== undefined
		: missionByTimerId(place.entity) !== null;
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
		// The map wall, a map or a mission with no run yet: the hub, while it
		// is open, rather than a 404 (12 Dec 2026). A merc or a run that is
		// not there stays a 404, and so does a map or mission no one made.
		if (
			place &&
			waitsForRuns(place) &&
			(await isOpen({ entity: null, page: "records" }))
		) {
			return NextResponse.redirect(new URL(RECORDS_HUB_PATH, request.url));
		}
		return NextResponse.rewrite(new URL(RECORDS_CLOSED_PATH, request.url));
	};
}
