import {
	TIMER_ALL_TIME,
	type TimerBoardRow,
	type TimerCategory,
	type TimerCompare,
	type TimerRunDetail,
	type TimerTrack,
	timedRunFinishers,
	timerPoints,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { eliteXpOf } from "./elite-xp";
import { placeOnBoard, readBoardTop, readRuns, squadOf } from "./timer-boards";
import { timerMissionTitle } from "./timer-catalog";
import {
	boardFilter,
	pbId,
	type StoredTimedRun,
	type StoredTimerPb,
	TIMED_RUNS,
	TIMER_PBS,
	type TimerBoardKey,
} from "./timer-store";
import { readWaveRecordsKept } from "./timer-wave-records";

// One run's page, and the split compare of a squad against the records.

export async function readTimerRunDetail(
	db: Db,
	runId: string,
	category: TimerCategory
): Promise<TimerRunDetail | null> {
	const run = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.findOne({ _id: runId });
	if (!run) {
		return null;
	}
	const board: TimerBoardKey = {
		category,
		missionId: run.missionId,
		period: TIMER_ALL_TIME,
		track: run.track,
	};
	const [held, record] = await Promise.all([
		db
			.collection<StoredTimerPb>(TIMER_PBS)
			.findOne({ ...boardFilter(board), runId }),
		readBoardTop(db, board),
	]);
	let recordRow: TimerBoardRow | null = null;
	if (record) {
		const recordStanding = await placeOnBoard(db, board, record);
		const recordRun =
			record.runId === run._id
				? run
				: (await readRuns(db, [record.runId])).get(record.runId);
		recordRow = {
			finishedAt: record.finishedAt,
			gapMs: 0,
			lostTries: recordRun?.lostTries ?? 0,
			place: 1,
			points: timerPoints(1, recordStanding.finishers, record.splitsMs.length),
			runId: record.runId,
			splitsMs: record.splitsMs,
			squad: recordRun
				? squadOf(recordRun)
				: [
						{
							displayName: record.displayName,
							fromStart: true,
							steamId: record.steamId,
						},
					],
			...(recordRun ? { startWave: recordRun.startWave } : {}),
			timeMs: record.timeMs,
		};
	}
	const place = held ? (await placeOnBoard(db, board, held)).place : null;
	const eliteXp = eliteXpOf(run);
	return {
		category,
		...(eliteXp ? { eliteXp } : {}),
		finishedAt: run.finishedAt,
		...(run.invalid ? { invalid: run.invalid } : {}),
		lostTries: run.lostTries ?? 0,
		mapId: run.mapId,
		missionId: run.missionId,
		place,
		record: recordRow,
		runId: run._id,
		seasonId: run.seasonId,
		splitsMs: run.splitsMs,
		squad: squadOf(run),
		startWave: run.startWave,
		timeMs: run.timeMs,
		title: timerMissionTitle(run.missionId),
		track: run.track,
	};
}

/** A short name for a squad run: its first mercs and how many more. */
function squadName(members: readonly { displayName: string }[]): string {
	const names = members.slice(0, 3).map((member) => member.displayName);
	const more = members.length - names.length;
	return more > 0 ? `${names.join(", ")} +${more}` : names.join(", ");
}

/** The record of a board as the compare shows it, or null on an empty board. */
async function readCompareRecord(db: Db, board: TimerBoardKey) {
	const top = await readBoardTop(db, board);
	if (!top) {
		return null;
	}
	const run = (await readRuns(db, [top.runId])).get(top.runId);
	const members = run
		? timedRunFinishers(run)
		: [{ displayName: top.displayName }];
	return {
		displayName: squadName(members),
		splitsMs: top.splitsMs,
		timeMs: top.timeMs,
	};
}

/** The personal bests of these mercs on one board. */
function readPersonalBests(
	db: Db,
	board: TimerBoardKey,
	steamIds: readonly string[]
): Promise<StoredTimerPb[]> {
	if (steamIds.length === 0) {
		return Promise.resolve([]);
	}
	return db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find({ _id: { $in: steamIds.map((steamId) => pbId(steamId, board)) } })
		.toArray();
}

export async function readTimerCompare(
	db: Db,
	missionId: string,
	track: TimerTrack,
	steamIds: readonly string[],
	seasonId: string
): Promise<TimerCompare> {
	const board = (period: string): TimerBoardKey => ({
		category: "any",
		missionId,
		period,
		track,
	});
	const allBoard = board(TIMER_ALL_TIME);
	const seasonBoard = board(seasonId);
	const [record, seasonRecord, mine, seasonMine, waves] = await Promise.all([
		readCompareRecord(db, allBoard),
		readCompareRecord(db, seasonBoard),
		readPersonalBests(db, allBoard, steamIds),
		readPersonalBests(db, seasonBoard, steamIds),
		readWaveRecordsKept(db, allBoard),
	]);
	const mineById = new Map(mine.map((doc) => [doc.steamId, doc]));
	const seasonById = new Map(seasonMine.map((doc) => [doc.steamId, doc]));
	const mercs = await Promise.all(
		steamIds.map(async (steamId) => {
			const pb = mineById.get(steamId);
			const place = pb ? (await placeOnBoard(db, allBoard, pb)).place : null;
			return {
				bestSegmentsMs: pb?.bestSegmentsMs ?? [],
				personalBestMs: pb?.timeMs ?? null,
				personalBestSplitsMs: pb?.splitsMs ?? [],
				place,
				seasonBestMs: seasonById.get(steamId)?.timeMs ?? null,
				steamId,
			};
		})
	);
	return {
		category: "any",
		mercs,
		missionId,
		record,
		seasonRecord,
		track,
		waveRecords: waves.waves.map((wave) => ({
			displayName: squadName(wave.squad.filter((merc) => merc.fromStart)),
			segmentMs: wave.segmentMs,
			wave: wave.wave,
		})),
	};
}
