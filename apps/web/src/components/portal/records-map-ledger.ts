// A map profile's ledger of missions, worked out once: each mission's boards
// and the one its times are read from, and which time columns hold anything.
// A column that no mission fills is left out, heading and cells (the
// per-board rule: no heading over nothing). No React.

import { summaryHasTime, type TimerMissionSummary } from "@renown/game-data";

import type { ProfileMission } from "./records-map-data";

export interface LedgerLine {
	/** The board the line's times come from: the full mission, else its first. */
	best: TimerMissionSummary | undefined;
	/** The mission's boards that hold a time (a chip names no empty board). */
	boards: readonly TimerMissionSummary[];
	mission: ProfileMission;
	/** The boards are named: several, or one that is not the full mission's,
	 *  whose record would pass for the mission's own. */
	named: boolean;
}

/** The ledger's time columns: none, the world record alone, or with yours. */
export type LedgerTimes = "all" | "none" | "record";

export interface Ledger {
	lines: readonly LedgerLine[];
	/** True when a mission has a board to name. */
	namesBoards: boolean;
	times: LedgerTimes;
}

function timesOf(lines: readonly LedgerLine[]): LedgerTimes {
	// A best time of yours is on a board that has its record.
	if (lines.some((line) => line.best?.you)) {
		return "all";
	}
	return lines.some((line) => line.best?.record) ? "record" : "none";
}

export function ledgerOf(
	missions: readonly ProfileMission[],
	boardsOf: (popfile: string) => readonly TimerMissionSummary[]
): Ledger {
	const lines = missions.map((mission) => {
		const boards = boardsOf(mission.popfile).filter(summaryHasTime);
		const best = boards.find((entry) => entry.track === "mission") ?? boards[0];
		const named =
			boards.length > 1 || (best !== undefined && best.track !== "mission");
		return { best, boards, mission, named };
	});
	return {
		lines,
		namesBoards: lines.some((line) => line.named),
		times: timesOf(lines),
	};
}
