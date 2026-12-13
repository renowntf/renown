// Pure helpers for the records hub: who holds a time, and missions grouped
// with their timed tracks.

import type {
	TimerFeedEntry,
	TimerMissionSummary,
	TimerSquadMember,
	TimerTrack,
} from "@renown/game-data";
import { TIMER_TRACKS } from "@renown/game-data";

/**
 * One row per run and kind, at most `limit`: a run that set the record in
 * several categories at once (any, stock, duo) reads as one row in the short
 * feed, which does not show the category.
 */
export function onePerRun(
	entries: readonly TimerFeedEntry[],
	limit: number
): TimerFeedEntry[] {
	const seen = new Set<string>();
	const rows: TimerFeedEntry[] = [];
	for (const entry of entries) {
		const key = `${entry.runId}:${entry.kind}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		rows.push(entry);
		if (rows.length >= limit) {
			break;
		}
	}
	return rows;
}

export function holderLine(
	summary: { squad: readonly TimerSquadMember[] } | null
): string {
	if (!summary) {
		return "";
	}
	const names = summary.squad
		.filter((member) => member.fromStart)
		.map((member) => member.displayName);
	if (names.length <= 2) {
		return names.join(" and ");
	}
	return `${names[0]} and ${names.length - 1} more`;
}

/** One mission and its timed tracks, the way a surf map lists its main
 * course and bonuses: one photo, then a row of times for every track. */
export interface MissionGroup {
	mapId: string;
	missionId: string;
	title: string;
	tracks: TimerMissionSummary[];
}

export function groupMissions(
	missions: readonly TimerMissionSummary[]
): MissionGroup[] {
	const groups = new Map<string, MissionGroup>();
	for (const mission of missions) {
		let group = groups.get(mission.missionId);
		if (!group) {
			group = {
				mapId: mission.mapId,
				missionId: mission.missionId,
				title: mission.title,
				tracks: [],
			};
			groups.set(mission.missionId, group);
		}
		group.tracks.push(mission);
	}
	const order = (track: TimerTrack) => TIMER_TRACKS.indexOf(track);
	for (const group of groups.values()) {
		group.tracks.sort((a, b) => order(a.track) - order(b.track));
	}
	return [...groups.values()];
}
