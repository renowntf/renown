import {
	type RenownAdminConfig,
	TIMER_ALL_TIME,
	TIMER_TRACKS,
	type TimerBoard,
	type TimerFeedEntry,
	type TimerIndex,
	type TimerMissionSummary,
	type TimerPersonalBest,
	type TimerPlayer,
	type TimerTrack,
	timerPoints,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	boardKey,
	boardRow,
	placeOnBoard,
	readBoard,
	readBoards,
	readPeriodBoards,
	readRuns,
	readStartWaves,
} from "./timer-boards";
import {
	catalogMission,
	enabledCatalogMissions,
	timerMissionTitle,
} from "./timer-catalog";
import { readRankingRows } from "./timer-ranking";
import {
	type StoredTimerFeed,
	type StoredTimerPb,
	TIMER_FEED,
	TIMER_PBS,
	type TimerBoardKey,
} from "./timer-store";

// The timer pages the site reads: a merc's page, one board, the records feed
// and the index of every board.

/** Most boards the records index lists. */
const INDEX_LIMIT = 500;
/** Most personal bests a player page lists. */
const PLAYER_PB_LIMIT = 400;
/** Board reads one player page runs at the same time. */
const PLAYER_READS_AT_ONCE = 8;

const TRACK_ORDER = new Map<TimerTrack, number>(
	TIMER_TRACKS.map((track, index) => [track, index])
);

/** Runs a task for every item, at most `limit` at a time, in order. */
async function mapLimited<T, R>(
	items: readonly T[],
	limit: number,
	task: (item: T) => Promise<R>
): Promise<R[]> {
	const results: R[] = [];
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next;
			next += 1;
			// biome-ignore lint/performance/noAwaitInLoops: each worker takes one item at a time on purpose
			results[index] = await task(items[index] as T);
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, worker)
	);
	return results;
}

/** The runs and size class boards of a merc, or null when they have none. */
export async function readTimerPlayer(
	db: Db,
	steamId: string,
	seasonId: string
): Promise<TimerPlayer | null> {
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const [allTime, season] = await Promise.all([
		pbs
			.find({ period: TIMER_ALL_TIME, steamId })
			.sort({ finishedAt: -1 })
			.limit(PLAYER_PB_LIMIT)
			.toArray(),
		pbs.find({ period: seasonId, steamId }).limit(PLAYER_PB_LIMIT).toArray(),
	]);
	if (allTime.length === 0 && season.length === 0) {
		return null;
	}
	const seasonBest = new Map(
		season.map((doc) => [
			`${doc.missionId}:${doc.track}:${doc.category}`,
			doc.timeMs,
		])
	);
	// The wave numbers of each best's splits: Blitz starts at a later wave.
	const [startWaves, boards] = await Promise.all([
		readStartWaves(
			db,
			allTime.map((doc) => doc.runId)
		),
		readBoards(db, TIMER_ALL_TIME, allTime),
	]);
	const personalBests = await mapLimited(
		allTime,
		PLAYER_READS_AT_ONCE,
		async (doc): Promise<TimerPersonalBest> => {
			const board = boards.get(boardKey(doc));
			const place = board?.places.get(steamId);
			const standing =
				board && place !== undefined
					? { finishers: board.finishers, place }
					: await placeOnBoard(
							db,
							{
								category: doc.category,
								missionId: doc.missionId,
								period: TIMER_ALL_TIME,
								track: doc.track,
							},
							doc
						);
			return {
				bestSegmentsMs: doc.bestSegmentsMs,
				category: doc.category,
				finishedAt: doc.finishedAt,
				finishers: standing.finishers,
				missionId: doc.missionId,
				place: standing.place,
				points: timerPoints(
					standing.place,
					standing.finishers,
					doc.splitsMs.length
				),
				runId: doc.runId,
				seasonBestMs:
					seasonBest.get(`${doc.missionId}:${doc.track}:${doc.category}`) ??
					null,
				splitsMs: doc.splitsMs,
				startWave: startWaves.get(doc.runId) ?? 1,
				timeMs: doc.timeMs,
				title: timerMissionTitle(doc.missionId),
				track: doc.track,
			};
		}
	);
	const [ranking, seasonRanking] = await Promise.all([
		readRankingRows(db, TIMER_ALL_TIME),
		readRankingRows(db, seasonId),
	]);
	const latest = allTime[0] ?? season[0];
	return {
		displayName: latest?.displayName ?? `Steam ${steamId.slice(-6)}`,
		personalBests,
		ranking: ranking.find((row) => row.steamId === steamId) ?? null,
		seasonRanking: seasonRanking.find((row) => row.steamId === steamId) ?? null,
		steamId,
	};
}

export async function readTimerBoard(
	db: Db,
	board: TimerBoardKey,
	page: { limit: number; offset: number },
	you: string | undefined,
	/** A country filter: rank only these mercs' personal bests. */
	only?: readonly string[]
): Promise<TimerBoard> {
	const ranked = await readBoard(db, board, only);
	const slice = ranked.runs.slice(page.offset, page.offset + page.limit);
	const yourPlace = you ? ranked.places.get(you) : undefined;
	const yourRun =
		yourPlace === undefined ? undefined : ranked.runs[yourPlace - 1];
	const runs = await readRuns(db, [
		...slice.map((run) => run.runId),
		...(yourRun ? [yourRun.runId] : []),
	]);
	return {
		category: board.category,
		finishers: ranked.finishers,
		missionId: board.missionId,
		period: board.period,
		rows: slice.map((run) => boardRow(run, runs)),
		total: ranked.runs.length,
		track: board.track,
		you: yourRun ? boardRow(yourRun, runs) : null,
	};
}

export async function readTimerFeed(
	db: Db,
	limit: number
): Promise<TimerFeedEntry[]> {
	const rows = await db
		.collection<StoredTimerFeed>(TIMER_FEED)
		.find({})
		.sort({ createdAt: -1 })
		.limit(limit)
		.toArray();
	return rows.map((row) => ({
		category: row.category,
		finishedAt: row.finishedAt,
		gainMs: row.gainMs,
		kind: row.kind,
		missionId: row.missionId,
		runId: row.runId,
		squad: row.squad,
		timeMs: row.timeMs,
		title: timerMissionTitle(row.missionId),
		track: row.track,
	}));
}

export async function readTimerIndex(
	db: Db,
	config: RenownAdminConfig,
	seasonId: string,
	you: string | undefined
): Promise<TimerIndex> {
	const [allTime, season] = await Promise.all([
		readPeriodBoards(db, TIMER_ALL_TIME),
		readPeriodBoards(db, seasonId),
	]);
	const keys = new Map<string, { missionId: string; track: TimerTrack }>();
	for (const board of allTime.values()) {
		keys.set(`${board.missionId}:${board.track}`, board);
	}
	for (const mission of enabledCatalogMissions(config)) {
		const key = `${mission.missionId}:mission`;
		if (!keys.has(key)) {
			keys.set(key, { missionId: mission.missionId, track: "mission" });
		}
	}
	const chosen = [...keys.entries()]
		.map(([key, board]) => ({
			...board,
			key,
			title: timerMissionTitle(board.missionId),
		}))
		.sort(
			(a, b) =>
				(TRACK_ORDER.get(a.track) ?? 0) - (TRACK_ORDER.get(b.track) ?? 0) ||
				a.title.localeCompare(b.title) ||
				a.missionId.localeCompare(b.missionId)
		)
		.slice(0, INDEX_LIMIT);
	const runs = await readRuns(
		db,
		chosen.flatMap((board) =>
			[allTime.get(board.key)?.runs[0], season.get(board.key)?.runs[0]].flatMap(
				(run) => (run ? [run.runId] : [])
			)
		)
	);
	const missions = chosen.map((board): TimerMissionSummary => {
		const ranked = allTime.get(board.key);
		const seasonRanked = season.get(board.key);
		const record = ranked?.runs[0];
		const seasonRecord = seasonRanked?.runs[0];
		const catalog = catalogMission(board.missionId);
		const yourPlace = you ? ranked?.places.get(you) : undefined;
		const yourRun =
			yourPlace === undefined ? undefined : ranked?.runs[yourPlace - 1];
		return {
			finishers: ranked?.finishers ?? 0,
			mapId: catalog?.mapId ?? record?.mapId ?? "",
			missionId: board.missionId,
			record: record ? boardRow(record, runs) : null,
			seasonRecord: seasonRecord ? boardRow(seasonRecord, runs) : null,
			title: board.title,
			track: board.track,
			waves:
				board.track === "blitz"
					? (record?.splitsMs.length ?? 0)
					: (catalog?.waves ?? record?.splitsMs.length ?? 0),
			you: yourRun ? { place: yourRun.place, timeMs: yourRun.timeMs } : null,
		};
	});
	return { missions, seasonId };
}
