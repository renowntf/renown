"use client";

// Today's honours: one shared read of GET /api/renown/honors (game-data
// honors.ts) for the board on Records and every title worn on the page. Null
// until, or unless, the API answers: then no title shows.

import {
	HONORS_PATH,
	type HonorsAnswer,
	parseHonors,
} from "@renown/game-data";

import { sharedRead, useShared } from "./shared-answer";

export const honorsRead = sharedRead<HonorsAnswer | null>(
	HONORS_PATH,
	parseHonors,
	null
);

export function useHonors(): HonorsAnswer | null {
	return useShared(honorsRead).value;
}
