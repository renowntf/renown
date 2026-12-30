// Server code only. Whether the holiday event's page (/event) has an event
// to show, for its words, its share picture and the sitemap: the same rule
// as its tab (shell/tabs.ts), by the season in force as the API serves it,
// since Admin can pin a theme.

import { DEFAULT_SEASON, resolveSeasonalTheme } from "@renown/game-data";

import { seasonTab } from "@/components/shell/tabs";
import { isRecord } from "@/lib/api-read";
import { readApi } from "@/lib/server-api";

type ThemedSeason = Parameters<typeof resolveSeasonalTheme>[0];

/** The theme setting out of GET /api/renown/tunables (`{ season, ... }`). */
function parseThemedSeason(value: unknown): ThemedSeason | null {
	if (!(isRecord(value) && isRecord(value.season))) {
		return null;
	}
	const { label, theme } = value.season;
	// An unknown theme reads as "auto" (seasonThemeSetting).
	return typeof label === "string"
		? { label, theme: theme as ThemedSeason["theme"] }
		: null;
}

/** True while the event runs; by the calendar while the API cannot say. */
export async function eventRunning(now: Date = new Date()): Promise<boolean> {
	const season =
		(await readApi("/api/renown/tunables", parseThemedSeason)) ??
		DEFAULT_SEASON;
	return seasonTab(resolveSeasonalTheme(season, now).id).on;
}
