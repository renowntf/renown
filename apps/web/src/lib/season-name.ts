// The short name of the season in force ("Season 1"), for words that name it
// without a snapshot. Automated seasons roll on by themselves, so no page may
// print the name of the season it was built in.

import {
	DEFAULT_SEASON,
	resolveSeason,
	seasonLabelParts,
} from "@renown/game-data";

/** The season of this moment by the seasons Renown ships with. */
export function seasonNameAt(now: Date): string {
	return seasonLabelParts(resolveSeason(DEFAULT_SEASON, now)).season;
}
