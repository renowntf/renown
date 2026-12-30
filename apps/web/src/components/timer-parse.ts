// Timed missions from the API: the Records screens read every board, index,
// feed, ranking, player and run through these parsers, so a missing or wrong
// field becomes a default instead of a crash. The rules of the timer
// (formats, points, tiers) live in `timer.ts` of @renown/game-data.

import type {
	EliteXpAward,
	TimerBoard,
	TimerBoardRow,
	TimerCategory,
	TimerFeedEntry,
	TimerFeedKind,
	TimerIndex,
	TimerInvalidRun,
	TimerInvalidRuns,
	TimerMissionSummary,
	TimerPersonalBest,
	TimerPlayer,
	TimerRanking,
	TimerRankingRow,
	TimerRunDetail,
	TimerSquadMember,
	TimerTrack,
} from "@renown/game-data";
import {
	isTfClassId,
	isTimerCategory,
	isTimerTrack,
	parseTimerInvalid,
	runAfkOf,
	TIMER_ALL_TIME,
} from "@renown/game-data";

import { filledText, isRecord, parsedList } from "@/lib/api-read";

/** A whole number of at least zero, or null. */
function whole(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.round(value))
		: null;
}

/** A place on a board: 1 or more, or null. */
function place(value: unknown): number | null {
	const parsed = whole(value);
	return parsed !== null && parsed >= 1 ? parsed : null;
}

function times(value: unknown): number[] {
	return parsedList(value, whole);
}

function date(value: unknown): string | null {
	const raw = filledText(value);
	return raw && Number.isFinite(Date.parse(raw)) ? raw : null;
}

/** A board's track; anything unknown reads as the mission track. */
export function timerTrackOf(value: unknown): TimerTrack {
	return isTimerTrack(value) ? value : "mission";
}

/** A board's category; anything unknown reads as "any". */
export function timerCategoryOf(value: unknown): TimerCategory {
	return isTimerCategory(value) ? value : "any";
}

function parseSquadMember(value: unknown): TimerSquadMember | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = filledText(value.steamId);
	if (!steamId) {
		return null;
	}
	const country = filledText(value.country);
	const afk = runAfkOf(value.afk);
	return {
		...(afk ? { afk } : {}),
		classId: isTfClassId(value.classId) ? value.classId : null,
		country: country && /^[A-Z]{2}$/.test(country) ? country : null,
		displayName: filledText(value.displayName) ?? "Mercenary",
		fromStart: value.fromStart !== false,
		steamId,
	};
}

/** A run's squad: every merc with a Steam id. */
export function parseTimerSquad(value: unknown): TimerSquadMember[] {
	return parsedList(value, parseSquadMember);
}

const squad = parseTimerSquad;

export function parseBoardRow(value: unknown): TimerBoardRow | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = filledText(value.runId);
	const timeMs = whole(value.timeMs);
	const rank = place(value.place);
	if (!(runId && timeMs && rank)) {
		return null;
	}
	return {
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		gapMs: whole(value.gapMs) ?? 0,
		lostTries: whole(value.lostTries) ?? 0,
		place: rank,
		points: whole(value.points) ?? 0,
		runId,
		splitsMs: times(value.splitsMs),
		squad: squad(value.squad),
		startWave: place(value.startWave) ?? 1,
		timeMs,
	};
}

export function parseTimerBoard(value: unknown): TimerBoard | null {
	if (!(isRecord(value) && Array.isArray(value.rows))) {
		return null;
	}
	const rows = parsedList(value.rows, parseBoardRow);
	return {
		category: timerCategoryOf(value.category),
		finishers: whole(value.finishers) ?? 0,
		missionId: filledText(value.missionId) ?? "",
		period: filledText(value.period) ?? TIMER_ALL_TIME,
		rows,
		total: Math.max(whole(value.total) ?? 0, rows.length),
		track: timerTrackOf(value.track),
		you: parseBoardRow(value.you),
	};
}

function parseYou(value: unknown): TimerMissionSummary["you"] {
	if (!isRecord(value)) {
		return null;
	}
	const rank = place(value.place);
	const timeMs = whole(value.timeMs);
	return rank && timeMs ? { place: rank, timeMs } : null;
}

function parseMissionSummary(value: unknown): TimerMissionSummary | null {
	if (!isRecord(value)) {
		return null;
	}
	const missionId = filledText(value.missionId);
	if (!missionId) {
		return null;
	}
	return {
		finishers: whole(value.finishers) ?? 0,
		mapId: filledText(value.mapId) ?? "",
		missionId,
		record: parseBoardRow(value.record),
		seasonRecord: parseBoardRow(value.seasonRecord),
		title: filledText(value.title) ?? missionId,
		track: timerTrackOf(value.track),
		waves: whole(value.waves) ?? 0,
		you: parseYou(value.you),
	};
}

export function parseTimerIndex(value: unknown): TimerIndex | null {
	if (!(isRecord(value) && Array.isArray(value.missions))) {
		return null;
	}
	return {
		missions: parsedList(value.missions, parseMissionSummary),
		seasonId: filledText(value.seasonId) ?? "",
	};
}

const FEED_KINDS: readonly TimerFeedKind[] = [
	"record",
	"season-record",
	"first-clear",
];

function parseFeedEntry(value: unknown): TimerFeedEntry | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = filledText(value.runId);
	const missionId = filledText(value.missionId);
	const timeMs = whole(value.timeMs);
	const finishedAt = date(value.finishedAt);
	if (!(runId && missionId && timeMs && finishedAt)) {
		return null;
	}
	const gainMs = whole(value.gainMs);
	return {
		category: timerCategoryOf(value.category),
		finishedAt,
		gainMs: gainMs && gainMs > 0 ? gainMs : null,
		kind: FEED_KINDS.find((kind) => kind === value.kind) ?? "record",
		missionId,
		runId,
		squad: squad(value.squad),
		timeMs,
		title: filledText(value.title) ?? missionId,
		track: timerTrackOf(value.track),
	};
}

export function parseTimerFeed(value: unknown): TimerFeedEntry[] | null {
	if (!(isRecord(value) && Array.isArray(value.entries))) {
		return null;
	}
	return parsedList(value.entries, parseFeedEntry);
}

function parseRankingRow(value: unknown): TimerRankingRow | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = filledText(value.steamId);
	const rank = place(value.place);
	if (!(steamId && rank)) {
		return null;
	}
	return {
		displayName: filledText(value.displayName) ?? "Mercenary",
		place: rank,
		points: whole(value.points) ?? 0,
		records: whole(value.records) ?? 0,
		runs: whole(value.runs) ?? 0,
		steamId,
		tierId: filledText(value.tierId) ?? "normal",
	};
}

export function parseTimerRanking(value: unknown): TimerRanking | null {
	if (!(isRecord(value) && Array.isArray(value.rows))) {
		return null;
	}
	const rows = parsedList(value.rows, parseRankingRow);
	return {
		period: filledText(value.period) ?? TIMER_ALL_TIME,
		ranked: Math.max(whole(value.ranked) ?? 0, rows.length),
		rows,
		you: parseRankingRow(value.you),
	};
}

function parsePersonalBest(value: unknown): TimerPersonalBest | null {
	if (!isRecord(value)) {
		return null;
	}
	const missionId = filledText(value.missionId);
	const runId = filledText(value.runId);
	const timeMs = whole(value.timeMs);
	if (!(missionId && runId && timeMs)) {
		return null;
	}
	const seasonBestMs = whole(value.seasonBestMs);
	return {
		bestSegmentsMs: times(value.bestSegmentsMs),
		category: timerCategoryOf(value.category),
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		finishers: whole(value.finishers) ?? 0,
		missionId,
		place: place(value.place) ?? 0,
		points: whole(value.points) ?? 0,
		runId,
		seasonBestMs: seasonBestMs && seasonBestMs > 0 ? seasonBestMs : null,
		splitsMs: times(value.splitsMs),
		startWave: place(value.startWave) ?? 1,
		timeMs,
		title: filledText(value.title) ?? missionId,
		track: timerTrackOf(value.track),
	};
}

export function parseTimerPlayer(value: unknown): TimerPlayer | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = filledText(value.steamId);
	if (!steamId) {
		return null;
	}
	return {
		displayName: filledText(value.displayName) ?? "Mercenary",
		personalBests: parsedList(value.personalBests, parsePersonalBest),
		ranking: parseRankingRow(value.ranking),
		seasonRanking: parseRankingRow(value.seasonRanking),
		steamId,
	};
}

/** The Elite XP a run paid, or null for none. */
function parseEliteXp(value: unknown): EliteXpAward | null {
	if (!isRecord(value)) {
		return null;
	}
	const fiveStarSeconds = whole(value.fiveStarSeconds);
	const secondsSaved = whole(value.secondsSaved);
	const xp = whole(value.xp);
	return fiveStarSeconds && secondsSaved && xp
		? { fiveStarSeconds, secondsSaved, xp }
		: null;
}

export function parseTimerRun(value: unknown): TimerRunDetail | null {
	if (!isRecord(value)) {
		return null;
	}
	const runId = filledText(value.runId);
	const missionId = filledText(value.missionId);
	const timeMs = whole(value.timeMs);
	if (!(runId && missionId && timeMs)) {
		return null;
	}
	const eliteXp = parseEliteXp(value.eliteXp);
	return {
		category: timerCategoryOf(value.category),
		...(eliteXp ? { eliteXp } : {}),
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		invalid: parseTimerInvalid(value.invalid),
		lostTries: whole(value.lostTries) ?? 0,
		mapId: filledText(value.mapId) ?? "",
		missionId,
		place: place(value.place),
		record: parseBoardRow(value.record),
		runId,
		seasonId: filledText(value.seasonId) ?? "",
		splitsMs: times(value.splitsMs),
		squad: squad(value.squad),
		startWave: place(value.startWave) ?? 1,
		timeMs,
		title: filledText(value.title) ?? missionId,
		track: timerTrackOf(value.track),
	};
}

function parseInvalidRun(value: unknown): TimerInvalidRun | null {
	if (!isRecord(value)) {
		return null;
	}
	const invalid = parseTimerInvalid(value.invalid);
	const runId = filledText(value.runId);
	const timeMs = whole(value.timeMs);
	if (!(invalid && runId && timeMs)) {
		return null;
	}
	return {
		finishedAt: date(value.finishedAt) ?? new Date(0).toISOString(),
		invalid,
		lostTries: whole(value.lostTries) ?? 0,
		runId,
		squad: squad(value.squad),
		timeMs,
	};
}

/** The runs of a board that do not count. */
export function parseTimerInvalidRuns(value: unknown): TimerInvalidRuns | null {
	if (!(isRecord(value) && Array.isArray(value.rows))) {
		return null;
	}
	const rows = parsedList(value.rows, parseInvalidRun);
	return { rows, total: Math.max(rows.length, whole(value.total) ?? 0) };
}
