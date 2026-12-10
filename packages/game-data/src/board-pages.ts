// Which board page an address stands for (board-kinds.ts), so the proxy, the
// links and the sitemap all read one answer. A page's share image is the
// page itself: /records/map/x/opengraph-image follows /records/map/x.

import type { BoardPageId } from "./board-kinds";

/** A board page and, for a page of one thing, that thing's id. */
export interface BoardPlace {
	/** The map, mission, merc or run; null on a page of many. */
	entity: string | null;
	page: BoardPageId;
}

const TRAILING_SLASHES = /\/+$/;
/** Next's image routes under a page: opengraph-image, twitter-image, with or
 *  without the hash Next adds to the name. */
const IMAGE_SEGMENT = /^(opengraph|twitter)-image(-[\w-]+)?(\.\w+)?$/;
/** /records/<first> words that are not a mission. */
const RECORDS_WORDS = new Set(["map", "player", "run"]);

function decode(part: string): string {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

function recordsPlace(parts: readonly string[]): BoardPlace | null {
	const [first, second, ...rest] = parts;
	if (first === undefined) {
		return { entity: null, page: "records" };
	}
	if (rest.length > 0) {
		return null;
	}
	if (first === "map") {
		return second === undefined
			? { entity: null, page: "recordsMaps" }
			: { entity: second, page: "recordsMap" };
	}
	if (first === "player" || first === "run") {
		return second === undefined
			? null
			: {
					entity: second,
					page: first === "player" ? "recordsPlayer" : "recordsRun",
				};
	}
	return second === undefined && !RECORDS_WORDS.has(first)
		? { entity: first, page: "recordsMission" }
		: null;
}

/**
 * The board page of a path, or null for any other address. A path under
 * /stats or /records that no page answers is null too: Next answers it 404.
 */
export function boardPlaceOf(pathname: string): BoardPlace | null {
	const parts = pathname
		.replace(TRAILING_SLASHES, "")
		.split("/")
		.filter(Boolean)
		.map(decode);
	if (parts.length > 1 && IMAGE_SEGMENT.test(parts.at(-1) ?? "")) {
		parts.pop();
	}
	const [root, ...rest] = parts;
	if (root === "stats") {
		return rest.length === 0 ? { entity: null, page: "stats" } : null;
	}
	return root === "records" ? recordsPlace(rest) : null;
}
