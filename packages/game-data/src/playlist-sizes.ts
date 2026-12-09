// How many entries one window of each playlist can hold at most, from the
// same numbers the windows are picked with (playlist-window.ts and the
// playlist modules). The queue's cap on named missions (party-queue-rules.ts)
// is built from these, so a bigger playlist raises it by itself.

import { GAUNTLET_WEEKLY_MAPS } from "./gauntlet-playlist";
import { INVASION_WEEKLY_MISSIONS } from "./invasion-playlist";
import { OBJECTIVE_WEEKLY_MAPS } from "./objective-playlists";
import type { PlaylistId } from "./playlist-ids";
import {
	MAX_DAILY_EXPEDITIONS,
	MAX_WEEKLY_MISSIONS,
} from "./rotation-candidates";

/** Maps one Blitz slot runs. */
export const BLITZ_SLOT_MAPS = 2;
/** Missions an Elite Ops week runs. */
export const ELITE_WEEKLY_MISSIONS = 3;

/** The most entries one window of each playlist holds. */
export const PLAYLIST_MAX_ENTRIES: Readonly<Record<PlaylistId, number>> = {
	blitz: BLITZ_SLOT_MAPS,
	elite: ELITE_WEEKLY_MISSIONS,
	escort: OBJECTIVE_WEEKLY_MAPS,
	expeditions: MAX_DAILY_EXPEDITIONS,
	gauntlet: GAUNTLET_WEEKLY_MAPS,
	invasion: INVASION_WEEKLY_MISSIONS,
	missions: MAX_WEEKLY_MISSIONS,
	raid: OBJECTIVE_WEEKLY_MAPS,
};
