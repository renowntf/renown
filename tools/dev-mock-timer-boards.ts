// The timer mock's answers (see dev-mock-timer.ts): boards, the index, the
// ranking, the feed of records, a merc's personal bests and one run, all
// worked out from the example runs of dev-mock-timer-runs.ts.

import type {
	TimerBoardRow,
	TimerCategory,
	TimerFeedEntry,
	TimerFeedKind,
	TimerIndex,
	TimerInvalidRuns,
	TimerMissionSummary,
	TimerPersonalBest,
	TimerPlayer,
	TimerRankingRow,
	TimerRunDetail,
	TimerSquadMember,
	TimerTrack,
} from "../packages/game-data/src/index";
import {
	compareTimedRuns,
	mergeBestSegments,
	TIMER_ALL_TIME,
	timerPoints,
	timerSizeCategory,
	timerTierForPlace,
} from "../packages/game-data/src/index";
import { DAY } from "./dev-mock/time";
import {
	finishedAt,
	finishersOf,
	INVALID_RUNS,
	ME,
	MOCK_CLASSES,
	type Route,
	ROUTES,
	RUNS,
	type Run,
	routeOf,
	SEASON_ID,
	SEASON_START,
	timeOf,
} from "./dev-mock-timer-runs";

function inPeriod(run: Run, period: string): boolean {
	return period === TIMER_ALL_TIME || run.at >= SEASON_START;
}

function inCategory(run: Run, category: TimerCategory): boolean {
	return (
		category === "any" ||
		timerSizeCategory(finishersOf(run).length) === category
	);
}

export interface Board {
	/** Each merc's best run here. */
	best: Map<string, Run>;
	route: Route;
	rows: TimerBoardRow[];
}

/** A board as the API keeps it: every merc's best run, each run once. */
export function boardOf(
	missionId: string,
	track: TimerTrack,
	category: TimerCategory,
	period: string
): Board | null {
	const route = routeOf(missionId, track);
	if (!route) {
		return null;
	}
	const runs = RUNS.filter(
		(run) =>
			run.missionId === missionId &&
			run.track === track &&
			inPeriod(run, period) &&
			inCategory(run, category)
	).sort((a, b) =>
		compareTimedRuns(
			{ finishedAt: finishedAt(a), timeMs: timeOf(a) },
			{ finishedAt: finishedAt(b), timeMs: timeOf(b) }
		)
	);
	const best = new Map<string, Run>();
	for (const run of runs) {
		for (const merc of finishersOf(run)) {
			if (!best.has(merc.steamId)) {
				best.set(merc.steamId, run);
			}
		}
	}
	const listed = new Set(best.values());
	const top = runs.find((run) => listed.has(run));
	const rows = runs
		.filter((run) => listed.has(run))
		.map((run, index) => ({
			finishedAt: finishedAt(run),
			gapMs: top ? timeOf(run) - timeOf(top) : 0,
			lostTries: run.lostTries,
			place: index + 1,
			points: timerPoints(index + 1, best.size, route.waves),
			runId: run.runId,
			splitsMs: run.splitsMs,
			squad: run.squad,
			timeMs: timeOf(run),
		}));
	return { best, route, rows };
}

export function rowOf(entry: Board, steamId: string): TimerBoardRow | null {
	const run = entry.best.get(steamId);
	return run
		? (entry.rows.find((row) => row.runId === run.runId) ?? null)
		: null;
}

export function indexAnswer(signedIn: boolean): TimerIndex {
	const missions: TimerMissionSummary[] = ROUTES.map((route) => {
		const all = boardOf(route.missionId, route.track, "any", TIMER_ALL_TIME);
		const season = boardOf(route.missionId, route.track, "any", SEASON_ID);
		const you = signedIn && all ? rowOf(all, ME.steamId) : null;
		return {
			finishers: all?.best.size ?? 0,
			mapId: route.mapId,
			missionId: route.missionId,
			record: all?.rows[0] ?? null,
			seasonRecord: season?.rows[0] ?? null,
			title: route.title,
			track: route.track,
			waves: route.waves,
			you: you ? { place: you.place, timeMs: you.timeMs } : null,
		};
	});
	return { missions, seasonId: SEASON_ID };
}

export function rankingRows(period: string): TimerRankingRow[] {
	const totals = new Map<
		string,
		{ merc: TimerSquadMember; points: number; records: number; runs: number }
	>();
	for (const route of ROUTES) {
		const entry = boardOf(route.missionId, route.track, "any", period);
		if (!entry) {
			continue;
		}
		for (const [steamId, run] of entry.best) {
			const row = entry.rows.find((candidate) => candidate.runId === run.runId);
			const merc = run.squad.find((member) => member.steamId === steamId);
			if (!(row && merc)) {
				continue;
			}
			const total = totals.get(steamId) ?? {
				merc,
				points: 0,
				records: 0,
				runs: 0,
			};
			total.points += row.points;
			total.records += row.place === 1 ? 1 : 0;
			total.runs += 1;
			totals.set(steamId, total);
		}
	}
	const sorted = [...totals.values()].sort(
		(a, b) =>
			b.points - a.points ||
			a.merc.displayName.localeCompare(b.merc.displayName)
	);
	return sorted.map((total, position) => ({
		displayName: total.merc.displayName,
		place: position + 1,
		points: total.points,
		records: total.records,
		runs: total.runs,
		steamId: total.merc.steamId,
		...(position < 3 ? { classId: MOCK_CLASSES[position] } : {}),
		tierId: timerTierForPlace(position + 1, sorted.length).id,
	}));
}

export function feedEntries(limit: number): TimerFeedEntry[] {
	const entries: TimerFeedEntry[] = [];
	const allTime = new Map<string, number>();
	const season = new Map<string, number>();
	for (const run of RUNS) {
		const route = routeOf(run.missionId, run.track);
		if (!route) {
			continue;
		}
		const key = `${run.missionId}/${run.track}`;
		const time = timeOf(run);
		const best = allTime.get(key);
		const seasonBest = season.get(key);
		let kind: TimerFeedKind | null = null;
		let gainMs: number | null = null;
		if (best === undefined) {
			kind = "first-clear";
		} else if (time < best) {
			kind = "record";
			gainMs = best - time;
		} else if (
			run.at >= SEASON_START &&
			(seasonBest === undefined || time < seasonBest)
		) {
			kind = "season-record";
			gainMs = seasonBest === undefined ? null : seasonBest - time;
		}
		if (best === undefined || time < best) {
			allTime.set(key, time);
		}
		if (
			run.at >= SEASON_START &&
			(seasonBest === undefined || time < seasonBest)
		) {
			season.set(key, time);
		}
		if (kind) {
			entries.push({
				category: "any",
				finishedAt: finishedAt(run),
				gainMs,
				kind,
				missionId: run.missionId,
				runId: run.runId,
				squad: run.squad,
				timeMs: time,
				title: route.title,
				track: run.track,
			});
		}
	}
	return entries.reverse().slice(0, limit);
}

/** An example first day with Renown, from 0 to 5 years back, fixed per merc,
 *  so the Years of service medal shows on some player pages. */
function exampleServiceSince(steamId: string): string {
	let hash = 0;
	for (const char of steamId) {
		hash = (hash * 31 + char.charCodeAt(0)) % 100_003;
	}
	const daysBack = 120 + (hash % 1700);
	return new Date(Date.now() - daysBack * DAY).toISOString();
}

export function playerAnswer(
	steamId: string
): (TimerPlayer & { serviceSince: string }) | null {
	const personalBests: TimerPersonalBest[] = [];
	let displayName = "";
	for (const route of ROUTES) {
		const all = boardOf(route.missionId, route.track, "any", TIMER_ALL_TIME);
		const run = all?.best.get(steamId);
		const row = all ? rowOf(all, steamId) : null;
		if (!(all && run && row)) {
			continue;
		}
		displayName =
			run.squad.find((merc) => merc.steamId === steamId)?.displayName ??
			displayName;
		const season = boardOf(route.missionId, route.track, "any", SEASON_ID);
		const seasonRun = season?.best.get(steamId);
		let bestSegmentsMs: number[] | null = null;
		for (const own of RUNS) {
			if (
				own.missionId === route.missionId &&
				own.track === route.track &&
				finishersOf(own).some((merc) => merc.steamId === steamId)
			) {
				bestSegmentsMs = mergeBestSegments(bestSegmentsMs, own.splitsMs);
			}
		}
		personalBests.push({
			bestSegmentsMs: bestSegmentsMs ?? [],
			category: "any",
			finishedAt: row.finishedAt,
			finishers: all.best.size,
			missionId: route.missionId,
			place: row.place,
			points: row.points,
			runId: row.runId,
			seasonBestMs: seasonRun ? timeOf(seasonRun) : null,
			splitsMs: row.splitsMs,
			timeMs: row.timeMs,
			title: route.title,
			track: route.track,
		});
	}
	if (personalBests.length === 0) {
		return null;
	}
	return {
		displayName,
		personalBests,
		ranking:
			rankingRows(TIMER_ALL_TIME).find((row) => row.steamId === steamId) ??
			null,
		seasonRanking:
			rankingRows(SEASON_ID).find((row) => row.steamId === steamId) ?? null,
		serviceSince: exampleServiceSince(steamId),
		steamId,
	};
}

/** The example runs of a board that do not count, the newest first. */
export function invalidRuns(
	missionId: string,
	track: TimerTrack,
	category: TimerCategory,
	period: string
): TimerInvalidRuns {
	const rows = INVALID_RUNS.filter(
		(run) =>
			run.missionId === missionId &&
			run.track === track &&
			inPeriod(run, period) &&
			inCategory(run, category)
	)
		.sort((a, b) => b.at - a.at)
		.map((run) => ({
			finishedAt: finishedAt(run),
			invalid: run.invalid,
			lostTries: run.lostTries,
			runId: run.runId,
			squad: run.squad,
			timeMs: timeOf(run),
		}));
	return { rows, total: rows.length };
}

export function runDetail(runId: string): TimerRunDetail | null {
	const marked = INVALID_RUNS.find((entry) => entry.runId === runId);
	const run = marked ?? RUNS.find((entry) => entry.runId === runId);
	const route = run ? routeOf(run.missionId, run.track) : undefined;
	if (!(run && route)) {
		return null;
	}
	const all = boardOf(run.missionId, run.track, "any", TIMER_ALL_TIME);
	return {
		category: "any",
		finishedAt: finishedAt(run),
		...(marked ? { invalid: marked.invalid } : {}),
		lostTries: run.lostTries,
		mapId: route.mapId,
		missionId: run.missionId,
		place: all?.rows.find((row) => row.runId === runId)?.place ?? null,
		record: all?.rows[0] ?? null,
		runId,
		seasonId: run.at >= SEASON_START ? SEASON_ID : "",
		splitsMs: run.splitsMs,
		squad: run.squad,
		startWave: route.startWave,
		timeMs: timeOf(run),
		title: route.title,
		track: run.track,
	};
}
