// A board's route and what it asks the records API, with no React.

import type { RecordsRoute } from "../timer-view";

export type BoardRoute = Extract<RecordsRoute, { kind: "board" }>;

/** The API path of one page of a board, for one period. */
export function boardPath(
	route: BoardRoute,
	period: string,
	offset: number,
	limit: number
): string {
	const query = new URLSearchParams({
		category: route.category,
		limit: String(limit),
		missionId: route.missionId,
		offset: String(offset),
		period,
		track: route.track,
	});
	return `/board?${query.toString()}`;
}

const MAP_PREFIX = /^mvm_/;
const SEPARATORS = /[_-]+/g;

/** A mission id with no title from the API, made readable. */
export function fallbackTitle(missionId: string): string {
	return missionId.replace(MAP_PREFIX, "").replaceAll(SEPARATORS, " ");
}
