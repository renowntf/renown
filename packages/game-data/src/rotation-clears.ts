// Rotation clears. A mission that comes back in rotation is not cleared for
// this round: the board shows it open again, with a mark that the merc
// cleared it in an earlier round. Clearing it again in the round pays the
// clear XP again, once per merc, mission and round. The amount is set by the
// waves the playlist runs, with a floor and a ceiling, so a long mission is
// worth more than a short one and no repeat pays a fortune. The first clear
// ever still gives the mission's season title and banner (mvm-missions.ts).
//
// The API strikes the payout when a game server reports the win
// (rotation-clear-store.ts) and the game server pays it like contract XP.

import type { PlaylistEntry, PlaylistState } from "./playlist-types";
import { missionKey } from "./party";

/** XP for each wave the playlist runs of the mission. */
export const ROTATION_CLEAR_XP_PER_WAVE = 100;
/** The least a clear pays: a Blitz that starts on the last waves. */
export const ROTATION_CLEAR_XP_MIN = 200;
/** The most a clear pays, whatever the mission's length. */
export const ROTATION_CLEAR_XP_MAX = 800;

/** The payout kind in a sync answer's `contractXp`, for the game's chat. */
export const ROTATION_CLEAR_KIND = "clear";

type ClearableEntry = Pick<PlaylistEntry, "mode" | "startWave" | "waves">;

/**
 * The XP one clear of this entry pays in a round. An Expedition never ends,
 * so it has no clear and pays nothing here.
 */
export function rotationClearXp(entry: ClearableEntry): number {
	if (entry.mode !== "rift" || !entry.waves || entry.waves < 1) {
		return 0;
	}
	const played = entry.waves - Math.max(1, entry.startWave) + 1;
	return Math.min(
		ROTATION_CLEAR_XP_MAX,
		Math.max(ROTATION_CLEAR_XP_MIN, ROTATION_CLEAR_XP_PER_WAVE * played)
	);
}

/** One merc's clear of one entry in one round: the payout's key. */
export function rotationClearKey(
	steamId: string,
	entryId: string,
	roundKey: string
): string {
	return `${steamId}:${entryId}:${roundKey}`;
}

export interface RotationClearRound {
	entry: PlaylistEntry;
	/** The window's key: one round of the playlist. */
	roundKey: string;
	startsAt: string;
	endsAt: string;
}

/**
 * The round a won run belongs to: the current window of its playlist that
 * runs the mission. Null when the playlist is unknown, the mission is not in
 * the window or the entry has nothing to clear.
 */
export function rotationClearRound(
	states: readonly PlaylistState[],
	playlistId: string | null | undefined,
	missionId: string
): RotationClearRound | null {
	if (!playlistId) {
		return null;
	}
	const state = states.find(
		(candidate) => candidate.playlist.id === playlistId
	);
	if (!state) {
		return null;
	}
	const mission = missionKey(missionId);
	const entry = state.current.entries.find(
		(candidate) =>
			candidate.popfile !== null &&
			missionKey(candidate.popfile) === mission &&
			rotationClearXp(candidate) > 0
	);
	if (!entry) {
		return null;
	}
	return {
		endsAt: state.current.endsAt,
		entry,
		roundKey: state.current.key,
		startsAt: state.current.startsAt,
	};
}

/**
 * When each entry's round started, by entry id: a clear before it belongs to
 * an earlier round. The next window's entries start when it starts.
 */
export function roundStarts(
	states: readonly PlaylistState[]
): ReadonlyMap<string, number> {
	const starts = new Map<string, number>();
	for (const state of states) {
		for (const window of [state.current, state.next]) {
			const at = Date.parse(window.startsAt);
			for (const entry of window.entries) {
				if (!starts.has(entry.id)) {
					starts.set(entry.id, at);
				}
			}
		}
	}
	return starts;
}
