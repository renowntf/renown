"use client";

// The holiday event's tab as this device sees the season: the theme the API
// last sent (season-theme.ts), or the calendar's until it has.

import { useSeasonTheme } from "../season-theme";
import { type SeasonTab, seasonTab } from "./tabs";

export function useSeasonTab(): SeasonTab {
	return seasonTab(useSeasonTheme().theme);
}
