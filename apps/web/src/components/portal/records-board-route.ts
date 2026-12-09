// A board's route and what it asks the records API, with no React.

import { missionByTimerId } from "@/lib/share-data";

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

/**
 * A board's heading while the API has no title for it (no runs yet, or the
 * API is down): the mission's own name from the shared data, the same name
 * the page title uses, else the id made readable for a mission it lacks.
 */
export function fallbackTitle(missionId: string): string {
	const mission = missionByTimerId(missionId);
	if (mission) {
		return mission.name;
	}
	return missionId.replace(MAP_PREFIX, "").replaceAll(SEPARATORS, " ");
}
