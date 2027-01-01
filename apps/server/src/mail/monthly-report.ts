import type { MonthlyActivity, MonthlyReportData } from "@renown/emails";
import {
	findMapById,
	isObjectivePlaylistId,
	isPlaylistId,
	isTfClassId,
	parseRunScoreboard,
	type TfClassId,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { whole } from "../lib/stored-values";
import { RUN_SESSIONS } from "../run-stats";
import { catalogMission } from "../timer-catalog";

// One merc's month, from their rows of `renown_run_sessions` (one row per merc
// and run). Only what the runs say: XP is not kept by month, so the report
// leaves it out, as it does giants and tanks when no run counted them.

/** Most runs one report reads, newest first. */
const RUNS_MAX = 5000;
/** The days of a month the report of the month before still goes out. */
const SEND_DAYS = 7;

/** A calendar month, UTC. */
export interface ReportMonth {
	from: Date;
	/** "2026-11". */
	key: string;
	/** "November 2026". */
	label: string;
	/** The start of the next month. */
	to: Date;
}

const LABEL = new Intl.DateTimeFormat("en-GB", {
	month: "long",
	timeZone: "UTC",
	year: "numeric",
});

/**
 * The month to report on now: the one that just ended, in the first days of
 * the next. Null later on: a report that late is old news.
 */
export function monthToReport(now: Date): ReportMonth | null {
	if (now.getUTCDate() > SEND_DAYS) {
		return null;
	}
	const year = now.getUTCFullYear();
	const month = now.getUTCMonth();
	const from = new Date(Date.UTC(year, month - 1, 1));
	return {
		from,
		key: from.toISOString().slice(0, 7),
		label: LABEL.format(from),
		to: new Date(Date.UTC(year, month, 1)),
	};
}

type Row = Record<string, unknown>;

/** The waves the merc cleared; an older plugin only told where the run ended. */
function wavesCleared(row: Row): number {
	if (Array.isArray(row.wavesCompleted)) {
		return row.wavesCompleted.length;
	}
	const wave = whole(row.wave);
	// A Gauntlet or Expedition session is never "completed": it counts only the
	// waves the merc survived (run-stats.ts reads it the same way).
	if (row.mode === "expedition" || row.playlistId === "gauntlet") {
		return wave;
	}
	return row.completed === true ? wave : Math.max(0, wave - 1);
}

function activityOf(rows: readonly Row[]): MonthlyActivity {
	const activity: MonthlyActivity = {
		missionsCleared: 0,
		missionsPlayed: rows.length,
		robotsDestroyed: 0,
		wavesCleared: 0,
	};
	let seconds = 0;
	for (const row of rows) {
		activity.missionsCleared += row.completed === true ? 1 : 0;
		activity.robotsDestroyed += whole(row.robots);
		activity.wavesCleared += wavesCleared(row);
		seconds += whole(row.durationSeconds);
		const board = parseRunScoreboard(row.scoreboard);
		if (board?.giantsKilled !== undefined) {
			activity.giantsDestroyed =
				(activity.giantsDestroyed ?? 0) + board.giantsKilled;
		}
		if (board?.tanksDestroyed !== undefined) {
			activity.tanksDestroyed =
				(activity.tanksDestroyed ?? 0) + board.tanksDestroyed;
		}
	}
	const hours = Math.round(seconds / 3600);
	return hours > 0 ? { ...activity, hoursPlayed: hours } : activity;
}

/** Runs whose clear times compare: from the first wave of a mission to the last. */
function isFullRun(row: Row): boolean {
	const { playlistId } = row;
	return !(
		playlistId === "blitz" ||
		playlistId === "gauntlet" ||
		(isPlaylistId(playlistId) && isObjectivePlaylistId(playlistId))
	);
}

/**
 * The clear with the least time per wave, so a long mission can win over a
 * short one. A mission or map the catalog has no name for is not shown.
 */
function bestRunOf(rows: readonly Row[]): MonthlyReportData["bestRun"] {
	let best: MonthlyReportData["bestRun"] = null;
	let bestPace = Number.POSITIVE_INFINITY;
	for (const row of rows) {
		const seconds = whole(row.durationSeconds);
		if (row.completed !== true || seconds === 0 || !isFullRun(row)) {
			continue;
		}
		const mission = catalogMission(String(row.missionId));
		const map = findMapById(String(row.map));
		const pace = mission ? seconds / Math.max(1, mission.waves) : bestPace;
		if (mission && map && pace < bestPace) {
			best = { mapName: map.label, missionName: mission.title, seconds };
			bestPace = pace;
		}
	}
	return best;
}

function mostPlayedClassOf(
	rows: readonly Row[]
): MonthlyReportData["mostPlayedClass"] {
	const secondsOf = new Map<TfClassId, number>();
	let total = 0;
	for (const row of rows) {
		const seconds = whole(row.durationSeconds);
		if (isTfClassId(row.classId) && seconds > 0) {
			secondsOf.set(row.classId, (secondsOf.get(row.classId) ?? 0) + seconds);
			total += seconds;
		}
	}
	const [most] = [...secondsOf].sort((a, b) => b[1] - a[1]);
	return most ? { classId: most[0], share: most[1] / total } : null;
}

/** The report's numbers from a merc's rows of the month. */
export function monthlyReportOf(
	rows: readonly Row[],
	monthLabel: string
): Omit<MonthlyReportData, "recordsPageOpen" | "steamId"> {
	return {
		activity: activityOf(rows),
		bestRun: bestRunOf(rows),
		monthLabel,
		mostPlayedClass: mostPlayedClassOf(rows),
	};
}

export async function readMonthlyReport(
	db: Db,
	steamId: string,
	month: ReportMonth
): Promise<ReturnType<typeof monthlyReportOf>> {
	const rows = await db
		.collection(RUN_SESSIONS)
		.find({ steamId, syncedAt: { $gte: month.from, $lt: month.to } })
		.sort({ syncedAt: -1 })
		.limit(RUNS_MAX)
		.toArray();
	return monthlyReportOf(rows, month.label);
}
