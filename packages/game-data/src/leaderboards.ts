// The portal's leaderboards: career, mission, season and wave boards.

import type { TfClassId } from "./live-match";
import type { GameModeId } from "./modes";

export interface LeaderboardEntry {
	/**
	 * The class the merc shows as on the podium: the newer of the class they
	 * last played and the one they picked on the site. Only the top three
	 * carry it; null when the API knows none.
	 */
	classId?: TfClassId | null;
	/** The merc's 2-letter country (country-boards.ts); null when hidden or unknown. */
	country?: string | null;
	displayName: string;
	mapId?: string;
	mode?: GameModeId;
	rank: number;
	/** The merc's player region (region-boards.ts); null when hidden or unknown. */
	region?: string | null;
	/** The merc's Steam ID, which also finds their equipped look. */
	steamId?: string;
	unit: string;
	value: number;
}

export interface LeaderboardSnapshot {
	career: readonly LeaderboardEntry[];
	mission: readonly LeaderboardEntry[];
	season: readonly LeaderboardEntry[];
	wave: readonly LeaderboardEntry[];
}

export const DEFAULT_LEADERBOARDS: LeaderboardSnapshot = {
	career: [],
	mission: [],
	season: [],
	wave: [],
};
