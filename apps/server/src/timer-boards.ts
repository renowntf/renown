import {
	squadClassId,
	type TimerBoardRow,
	type TimerSquadMember,
	type TimerTrack,
	timerPoints,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	BOARD_ORDER,
	boardFilter,
	compareHeld,
	type Held,
	type StoredTimedRun,
	type StoredTimerPb,
	TIMED_RUNS,
	TIMER_PBS,
	type TimerBoardKey,
} from "./timer-store";

// Timer boards: one board ranked from its personal bests, the place of one
// run on it, and the rows a board page shows.

/** Most personal bests one read of a board or a period looks at. */
const BOARD_SCAN_LIMIT = 10_000;
const PERIOD_SCAN_LIMIT = 50_000;

export interface RankedRun {
	finishedAt: string;
	gapMs: number;
	mapId: string;
	members: { displayName: string; firstSeen: number; steamId: string }[];
	place: number;
	points: number;
	runId: string;
	splitsMs: number[];
	timeMs: number;
}

export interface RankedBoard {
	finishers: number;
	missionId: string;
	/** The place of each merc's personal best, by Steam ID. */
	places: Map<string, number>;
	runs: RankedRun[];
	track: TimerTrack;
}

/**
 * One board from its personal bests: each run once, in board order, with
 * its place, gap to the top and points.
 */
function rankBoard(
	docs: readonly StoredTimerPb[],
	missionId: string,
	track: TimerTrack
): RankedBoard {
	const sorted = [...docs].sort(compareHeld);
	const finishers = new Set(sorted.map((doc) => doc.steamId)).size;
	const runs: RankedRun[] = [];
	const byRun = new Map<string, RankedRun>();
	const places = new Map<string, number>();
	for (const doc of sorted) {
		let run = byRun.get(doc.runId);
		if (!run) {
			const place = runs.length + 1;
			const leader = runs.at(0);
			run = {
				finishedAt: doc.finishedAt,
				gapMs: leader ? doc.timeMs - leader.timeMs : 0,
				mapId: doc.mapId,
				members: [],
				place,
				points: timerPoints(place, finishers, doc.splitsMs.length),
				runId: doc.runId,
				splitsMs: doc.splitsMs,
				timeMs: doc.timeMs,
			};
			runs.push(run);
			byRun.set(doc.runId, run);
		}
		run.members.push({
			displayName: doc.displayName,
			firstSeen: new Date(doc.firstSeenAt ?? doc.finishedAt).getTime(),
			steamId: doc.steamId,
		});
		places.set(doc.steamId, run.place);
	}
	return { finishers, missionId, places, runs, track };
}

export function squadOf(
	run: Pick<StoredTimedRun, "squad">
): TimerSquadMember[] {
	return run.squad.map((merc) => ({
		...(merc.afk ? { afk: merc.afk } : {}),
		// The class the merc set the time on, so a record's podium shows the
		// squad as they cleared it.
		classId: squadClassId(merc.className),
		displayName: merc.displayName,
		fromStart: merc.fromStart,
		steamId: merc.steamId,
	}));
}

export function boardRow(
	ranked: RankedRun,
	runs: ReadonlyMap<string, StoredTimedRun>
): TimerBoardRow {
	const stored = runs.get(ranked.runId);
	return {
		finishedAt: ranked.finishedAt,
		gapMs: ranked.gapMs,
		lostTries: stored?.lostTries ?? 0,
		place: ranked.place,
		points: ranked.points,
		runId: ranked.runId,
		// A short-handed run still counts; the board marks it.
		shortHanded: stored?.lowestTeamSize ?? null,
		splitsMs: ranked.splitsMs,
		squad: stored
			? squadOf(stored)
			: ranked.members.map((member) => ({
					classId: null,
					displayName: member.displayName,
					fromStart: true,
					steamId: member.steamId,
				})),
		// The wave numbers of the splits: Blitz starts at a later wave.
		...(stored ? { startWave: stored.startWave } : {}),
		timeMs: ranked.timeMs,
	};
}

/** The start wave of each run, by run id, for the wave numbers of splits. */
export async function readStartWaves(
	db: Db,
	runIds: readonly string[]
): Promise<Map<string, number>> {
	const unique = [...new Set(runIds)];
	if (unique.length === 0) {
		return new Map();
	}
	const rows = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.find({ _id: { $in: unique } }, { projection: { startWave: 1 } })
		.toArray();
	return new Map(rows.map((row) => [row._id, row.startWave]));
}

export async function readRuns(
	db: Db,
	runIds: readonly string[]
): Promise<Map<string, StoredTimedRun>> {
	const unique = [...new Set(runIds)];
	if (unique.length === 0) {
		return new Map();
	}
	const rows = await db
		.collection<StoredTimedRun>(TIMED_RUNS)
		.find({ _id: { $in: unique } })
		.toArray();
	return new Map(rows.map((row) => [row._id, row]));
}

/** The personal best at the top of a board, or null on an empty board. */
export async function readBoardTop(
	db: Db,
	board: TimerBoardKey
): Promise<StoredTimerPb | null> {
	const [top] = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find(boardFilter(board))
		.sort(BOARD_ORDER)
		.limit(1)
		.toArray();
	return top ?? null;
}

/** One board ranked; with `only`, ranked among those mercs (a country filter). */
export async function readBoard(
	db: Db,
	board: TimerBoardKey,
	only?: readonly string[]
): Promise<RankedBoard> {
	const docs = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find({
			...boardFilter(board),
			...(only ? { steamId: { $in: [...only] } } : {}),
		})
		.sort(BOARD_ORDER)
		.limit(BOARD_SCAN_LIMIT)
		.toArray();
	return rankBoard(docs, board.missionId, board.track);
}

/**
 * The place of one run on a board and how many mercs have a time there,
 * reading only the runs at or ahead of it.
 */
export async function placeOnBoard(
	db: Db,
	board: TimerBoardKey,
	held: Held
): Promise<{ finishers: number; place: number }> {
	const collection = db.collection<StoredTimerPb>(TIMER_PBS);
	const [ahead, finishers] = await Promise.all([
		collection
			.find(
				{ ...boardFilter(board), timeMs: { $lte: held.timeMs } },
				{ projection: { finishedAt: 1, runId: 1, timeMs: 1 } }
			)
			.limit(BOARD_SCAN_LIMIT)
			.toArray(),
		collection.countDocuments(boardFilter(board)),
	]);
	const runsAhead = new Set<string>();
	for (const doc of ahead) {
		if (doc.runId !== held.runId && compareHeld(doc, held) < 0) {
			runsAhead.add(doc.runId);
		}
	}
	return { finishers, place: runsAhead.size + 1 };
}

type BoardOfPeriod = Omit<TimerBoardKey, "period">;

export function boardKey(board: BoardOfPeriod): string {
	return `${board.missionId}:${board.track}:${board.category}`;
}

/**
 * These boards of one period ranked, by `boardKey`, in one read. Empty when
 * they hold more than one read looks at: `placeOnBoard` then still knows the
 * place of a run.
 */
export async function readBoards(
	db: Db,
	period: string,
	boards: readonly BoardOfPeriod[]
): Promise<Map<string, RankedBoard>> {
	const grouped = new Map<string, StoredTimerPb[]>(
		boards.map((board) => [boardKey(board), []])
	);
	if (grouped.size === 0) {
		return new Map();
	}
	const docs = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find({
			category: { $in: [...new Set(boards.map((board) => board.category))] },
			missionId: { $in: [...new Set(boards.map((board) => board.missionId))] },
			period,
		})
		.limit(PERIOD_SCAN_LIMIT)
		.toArray();
	if (docs.length === PERIOD_SCAN_LIMIT) {
		return new Map();
	}
	for (const doc of docs) {
		grouped.get(boardKey(doc))?.push(doc);
	}
	return new Map(
		boards.map((board) => [
			boardKey(board),
			rankBoard(
				grouped.get(boardKey(board)) ?? [],
				board.missionId,
				board.track
			),
		])
	);
}

/** Every board of one period in the `any` category, ranked. */
export async function readPeriodBoards(
	db: Db,
	period: string
): Promise<Map<string, RankedBoard>> {
	const docs = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find({ category: "any", period })
		.limit(PERIOD_SCAN_LIMIT)
		.toArray();
	const grouped = new Map<string, StoredTimerPb[]>();
	for (const doc of docs) {
		const key = `${doc.missionId}:${doc.track}`;
		const list = grouped.get(key);
		if (list) {
			list.push(doc);
		} else {
			grouped.set(key, [doc]);
		}
	}
	const boards = new Map<string, RankedBoard>();
	for (const [key, list] of grouped) {
		const first = list[0] as StoredTimerPb;
		boards.set(key, rankBoard(list, first.missionId, first.track));
	}
	return boards;
}
