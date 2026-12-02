import {
	AOT_ROUTES,
	compareTimedRuns,
	judgeTimedRun,
	MVM_MISSIONS,
	mergeBestSegments,
	type RenownAdminConfig,
	TIMER_ALL_TIME,
	TIMER_TRACKS,
	type TimedRunSubmission,
	type TimerBoard,
	type TimerBoardRow,
	type TimerCategory,
	type TimerCompare,
	type TimerFeedEntry,
	type TimerFeedKind,
	type TimerIndex,
	type TimerJudgement,
	type TimerMissionSummary,
	type TimerOutcome,
	type TimerPersonalBest,
	type TimerPlayer,
	type TimerRanking,
	type TimerRankingRow,
	type TimerRunDetail,
	type TimerSquadMember,
	type TimerSubmitAnswer,
	type TimerTrack,
	timedRunFinishers,
	timerCategoriesForSquad,
	timerPoints,
	timerSizeCategory,
	timerTierForPlace,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "./services/database";

// Timed missions: runs, personal bests, records and the rankings built on
// them. The rules live in `@renown/game-data` (timer.ts); this module keeps
// them in MongoDB.
//
// - `renown_timed_runs` holds one document per run, keyed serverId:runId.
// - `renown_timer_pbs` holds one document per merc, board and period, the
//   merc's best run there. A board is a mission, track and category.
// - `renown_timer_feed` holds the records feed.

export const TIMED_RUNS = "renown_timed_runs";
export const TIMER_PBS = "renown_timer_pbs";
export const TIMER_FEED = "renown_timer_feed";

/** Most personal bests one read of a board or a period looks at. */
const BOARD_SCAN_LIMIT = 10_000;
const PERIOD_SCAN_LIMIT = 50_000;
/** Most boards the records index lists. */
const INDEX_LIMIT = 500;
/** Most personal bests a player page lists. */
const PLAYER_PB_LIMIT = 400;

// MongoDB reads the keys of a sort or an index in the order written, so
// these keep their order instead of the usual sorted keys.

/** Board order: the faster time, then the run finished first. */
// biome-ignore assist/source/useSortedKeys: MongoDB sorts by the keys in order
const BOARD_ORDER = { timeMs: 1, finishedAt: 1 } as const;
// biome-ignore assist/source/useSortedKeys: index key order matters
const BOARD_INDEX = {
	missionId: 1,
	track: 1,
	category: 1,
	period: 1,
	timeMs: 1,
	finishedAt: 1,
} as const;
// biome-ignore assist/source/useSortedKeys: index key order matters
const PLAYER_INDEX = { steamId: 1, period: 1, finishedAt: -1 } as const;

export interface StoredSquadMember {
	className: string | null;
	displayName: string;
	fromStart: boolean;
	steamId: string;
}

export interface StoredTimedRun {
	_id: string;
	/** The squad size class of the run, from the mercs in from the start. */
	category: Exclude<TimerCategory, "any">;
	finishedAt: string;
	mapId: string;
	missionId: string;
	/** Null until the run was judged on every board. */
	outcomes: TimerOutcome[] | null;
	receivedAt: Date;
	seasonId: string;
	serverId: string;
	serverRunId: string;
	splitsMs: number[];
	squad: StoredSquadMember[];
	startWave: number;
	timeMs: number;
	track: TimerTrack;
}

export interface StoredTimerPb {
	_id: string;
	bestSegmentsMs: number[];
	category: TimerCategory;
	displayName: string;
	finishedAt: string;
	firstSeenAt: Date;
	mapId: string;
	missionId: string;
	period: string;
	runId: string;
	splitsMs: number[];
	steamId: string;
	timeMs: number;
	track: TimerTrack;
	updatedAt: Date;
}

export interface StoredTimerFeed {
	_id: string;
	category: TimerCategory;
	createdAt: Date;
	finishedAt: string;
	gainMs: number | null;
	kind: TimerFeedKind;
	missionId: string;
	period: string;
	runId: string;
	squad: TimerSquadMember[];
	timeMs: number;
	track: TimerTrack;
}

export interface TimerBoardKey {
	category: TimerCategory;
	missionId: string;
	period: string;
	track: TimerTrack;
}

// The mission catalog, by the mission id a game server reports.

interface CatalogMission {
	mapId: string;
	title: string;
	waves: number;
}

function runMissionId(popfile: string): string {
	return popfile.toLowerCase().replaceAll(/[^a-z0-9_-]/g, "-");
}

const CATALOG: ReadonlyMap<string, CatalogMission> = new Map(
	[
		...AOT_ROUTES.map((route) => ({
			mapId: route.mapId,
			popfile: route.popfile,
			title: route.label,
			waves: route.waves,
		})),
		...WORKSHOP_MISSIONS.map((mission) => ({
			mapId: mission.mapId,
			popfile: mission.popfile,
			title: mission.name,
			waves: mission.waves,
		})),
		...MVM_MISSIONS.map((mission) => ({
			mapId: mission.mapId,
			popfile: mission.popfile,
			title: mission.name,
			waves: mission.waves,
		})),
	].map((mission): [string, CatalogMission] => [
		runMissionId(mission.popfile),
		{ mapId: mission.mapId, title: mission.title, waves: mission.waves },
	])
);

export function timerMissionTitle(missionId: string): string {
	return CATALOG.get(missionId)?.title ?? missionId;
}

/** The missions of the catalog switched on in the configuration. */
function enabledCatalogMissions(
	config: RenownAdminConfig
): { mapId: string; missionId: string; title: string; waves: number }[] {
	const maps = new Set(config.enabledMapIds);
	const missions = new Set(config.enabledMissionIds);
	const seen = new Set<string>();
	return [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].flatMap((mission) => {
		const missionId = runMissionId(mission.popfile);
		if (
			!(maps.has(mission.mapId) && missions.has(mission.popfile)) ||
			seen.has(missionId)
		) {
			return [];
		}
		seen.add(missionId);
		return [
			{
				mapId: mission.mapId,
				missionId,
				title: mission.name,
				waves: mission.waves,
			},
		];
	});
}

// Boards.

function pbId(steamId: string, board: TimerBoardKey): string {
	return `${steamId}:${board.missionId}:${board.track}:${board.category}:${board.period}`;
}

function boardFilter(board: TimerBoardKey) {
	return {
		category: board.category,
		missionId: board.missionId,
		period: board.period,
		track: board.track,
	};
}

/** Board order, with the run id last so equal runs always sort the same. */
function compareHeld(
	a: { finishedAt: string; runId: string; timeMs: number },
	b: { finishedAt: string; runId: string; timeMs: number }
): number {
	return compareTimedRuns(a, b) || a.runId.localeCompare(b.runId);
}

interface RankedRun {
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

interface RankedBoard {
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

function squadOf(run: StoredTimedRun): TimerSquadMember[] {
	return run.squad.map((merc) => ({
		displayName: merc.displayName,
		fromStart: merc.fromStart,
		steamId: merc.steamId,
	}));
}

function boardRow(
	ranked: RankedRun,
	runs: ReadonlyMap<string, StoredTimedRun>
): TimerBoardRow {
	const stored = runs.get(ranked.runId);
	return {
		finishedAt: ranked.finishedAt,
		gapMs: ranked.gapMs,
		place: ranked.place,
		points: ranked.points,
		runId: ranked.runId,
		splitsMs: ranked.splitsMs,
		squad: stored
			? squadOf(stored)
			: ranked.members.map((member) => ({
					displayName: member.displayName,
					fromStart: true,
					steamId: member.steamId,
				})),
		timeMs: ranked.timeMs,
	};
}

async function readRuns(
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

async function readBoard(db: Db, board: TimerBoardKey): Promise<RankedBoard> {
	const docs = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find(boardFilter(board))
		.sort(BOARD_ORDER)
		.limit(BOARD_SCAN_LIMIT)
		.toArray();
	return rankBoard(docs, board.missionId, board.track);
}

/**
 * The place of one run on a board and how many mercs have a time there,
 * reading only the runs at or ahead of it.
 */
async function placeOnBoard(
	db: Db,
	board: TimerBoardKey,
	held: { finishedAt: string; runId: string; timeMs: number }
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

/** Every board of one period in the `any` category, ranked. */
async function readPeriodBoards(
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

// Ranking.

interface MercTally {
	displayName: string;
	firstSeen: number;
	latest: string;
	points: number;
	records: number;
	runs: number;
	steamId: string;
}

function rankMercs(
	boards: ReadonlyMap<string, RankedBoard>
): TimerRankingRow[] {
	const tallies = new Map<string, MercTally>();
	for (const board of boards.values()) {
		for (const run of board.runs) {
			for (const member of run.members) {
				const tally = tallies.get(member.steamId) ?? {
					displayName: member.displayName,
					firstSeen: Number.POSITIVE_INFINITY,
					latest: "",
					points: 0,
					records: 0,
					runs: 0,
					steamId: member.steamId,
				};
				tally.points += run.points;
				tally.runs += 1;
				if (run.place === 1) {
					tally.records += 1;
				}
				if (run.finishedAt > tally.latest) {
					tally.latest = run.finishedAt;
					tally.displayName = member.displayName;
				}
				tally.firstSeen = Math.min(tally.firstSeen, member.firstSeen);
				tallies.set(member.steamId, tally);
			}
		}
	}
	const ordered = [...tallies.values()]
		.filter((tally) => tally.points > 0)
		.sort(
			(a, b) =>
				b.points - a.points ||
				b.records - a.records ||
				a.firstSeen - b.firstSeen ||
				a.steamId.localeCompare(b.steamId)
		);
	return ordered.map((tally, index) => ({
		displayName: tally.displayName,
		place: index + 1,
		points: tally.points,
		records: tally.records,
		runs: tally.runs,
		steamId: tally.steamId,
		tierId: timerTierForPlace(index + 1, ordered.length).id,
	}));
}

/**
 * Every ranked merc of one period. The first-seen tie break uses the
 * earliest first finish of any board the merc holds a time on.
 */
async function readRankingRows(
	db: Db,
	period: string
): Promise<TimerRankingRow[]> {
	return rankMercs(await readPeriodBoards(db, period));
}

// Submitting a run.

function isDuplicateKey(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === 11_000
	);
}

function displayNameOf(merc: { displayName: string; steamId: string }) {
	return (
		merc.displayName.trim().slice(0, 64) || `Steam ${merc.steamId.slice(-6)}`
	);
}

/**
 * Writes a faster personal best. A slower or equal time never replaces a
 * stored one, even when two runs are written at once. False when a faster
 * time was already there.
 */
async function writePersonalBest(
	db: Db,
	existing: StoredTimerPb | null,
	doc: StoredTimerPb
): Promise<boolean> {
	const collection = db.collection<StoredTimerPb>(TIMER_PBS);
	const { _id, firstSeenAt: _firstSeenAt, ...fields } = doc;
	if (!existing) {
		try {
			await collection.insertOne(doc);
			return true;
		} catch (error) {
			if (!isDuplicateKey(error)) {
				throw error;
			}
		}
	}
	const result = await collection.updateOne(
		{ _id, timeMs: { $gt: doc.timeMs } },
		{ $set: fields }
	);
	return result.matchedCount > 0;
}

/** "all" and the season, the periods every run counts in. */
function periods(seasonId: string): string[] {
	return seasonId === TIMER_ALL_TIME
		? [TIMER_ALL_TIME]
		: [TIMER_ALL_TIME, seasonId];
}

interface Held {
	finishedAt: string;
	runId: string;
	timeMs: number;
}

function heldBy(doc: Held): Held {
	return { finishedAt: doc.finishedAt, runId: doc.runId, timeMs: doc.timeMs };
}

interface JudgedBoard {
	board: TimerBoardKey;
	outcomes: TimerOutcome[];
	/** What the run means for the board itself: a record or not. */
	record: TimerJudgement;
}

/**
 * One merc's finish on one board: judged against their personal best and
 * the record read before the run was written, and kept when it is faster.
 * Answers the run the merc holds on the board afterwards.
 */
async function judgeMerc(
	db: Db,
	run: StoredTimedRun,
	board: TimerBoardKey,
	merc: StoredSquadMember,
	recordMs: number | null,
	now: Date
): Promise<{ held: Held; judgement: TimerJudgement; steamId: string }> {
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const _id = pbId(merc.steamId, board);
	const existing = await pbs.findOne({ _id });
	const judgement = judgeTimedRun(run.timeMs, {
		personalBestMs: existing?.timeMs ?? null,
		recordMs,
	});
	const bestSegmentsMs = mergeBestSegments(
		existing?.bestSegmentsMs,
		run.splitsMs
	);
	if (
		judgement.improvedPersonalBest &&
		(await writePersonalBest(db, existing, {
			_id,
			bestSegmentsMs,
			category: board.category,
			displayName: merc.displayName,
			finishedAt: run.finishedAt,
			firstSeenAt: now,
			mapId: run.mapId,
			missionId: run.missionId,
			period: board.period,
			runId: run._id,
			splitsMs: run.splitsMs,
			steamId: merc.steamId,
			timeMs: run.timeMs,
			track: run.track,
			updatedAt: now,
		}))
	) {
		return {
			held: heldBy({ ...run, runId: run._id }),
			judgement,
			steamId: merc.steamId,
		};
	}
	// Not a personal best, but its waves still count for the best segments.
	const current = await pbs.findOneAndUpdate(
		{ _id },
		{ $set: { bestSegmentsMs, displayName: merc.displayName, updatedAt: now } },
		{ returnDocument: "after" }
	);
	const kept = current ?? existing;
	return {
		held: kept ? heldBy(kept) : heldBy({ ...run, runId: run._id }),
		judgement,
		steamId: merc.steamId,
	};
}

/** Judges a run for every merc in from the start on one board. */
async function judgeBoard(
	db: Db,
	run: StoredTimedRun,
	board: TimerBoardKey,
	now: Date
): Promise<JudgedBoard> {
	// The record is read once, before any merc of this run is written, so
	// every merc of the run is judged against the same time.
	const [top] = await db
		.collection<StoredTimerPb>(TIMER_PBS)
		.find(boardFilter(board))
		.sort(BOARD_ORDER)
		.limit(1)
		.toArray();
	const recordMs = top?.timeMs ?? null;
	const finishers = timedRunFinishers(run);
	const judged = await Promise.all(
		finishers.map((merc) => judgeMerc(db, run, board, merc, recordMs, now))
	);
	const outcomes = await Promise.all(
		judged.map(async ({ held, judgement, steamId }) => {
			const standing = await placeOnBoard(db, board, held);
			return {
				...judgement,
				category: board.category,
				finishers: standing.finishers,
				period: board.period,
				place: standing.place,
				steamId,
			};
		})
	);
	return {
		board,
		outcomes,
		record: judgeTimedRun(run.timeMs, { personalBestMs: null, recordMs }),
	};
}

/** The feed entry a run earns on one board, if any. */
function feedKind(
	judged: JudgedBoard,
	all: readonly JudgedBoard[]
): TimerFeedKind | null {
	if (!judged.record.record) {
		return null;
	}
	if (judged.board.period === TIMER_ALL_TIME) {
		return "record";
	}
	// A season record that is also the all-time record shows as the record.
	const allTime = all.find(
		(entry) =>
			entry.board.category === judged.board.category &&
			entry.board.period === TIMER_ALL_TIME
	);
	return allTime?.record.record ? null : "season-record";
}

/** Puts the records a run set on the feed, once per run and board. */
async function writeFeed(
	db: Db,
	run: StoredTimedRun,
	judged: readonly JudgedBoard[],
	now: Date
): Promise<void> {
	const feed = db.collection<StoredTimerFeed>(TIMER_FEED);
	const squad = squadOf(run);
	await Promise.all(
		judged.map(async (entry) => {
			const kind = feedKind(entry, judged);
			if (!kind) {
				return;
			}
			try {
				await feed.insertOne({
					_id: `${run._id}:${entry.board.category}:${entry.board.period}`,
					category: entry.board.category,
					createdAt: now,
					finishedAt: run.finishedAt,
					gainMs: entry.record.recordGainMs,
					kind,
					missionId: run.missionId,
					period: entry.board.period,
					runId: run._id,
					squad,
					timeMs: run.timeMs,
					track: run.track,
				});
			} catch (error) {
				if (!isDuplicateKey(error)) {
					throw error;
				}
			}
		})
	);
}

export interface SubmitResult {
	answer: TimerSubmitAnswer;
	repeat: boolean;
}

function storedAnswer(run: StoredTimedRun): SubmitResult {
	return {
		answer: { accepted: true, outcomes: run.outcomes ?? [], runId: run._id },
		repeat: true,
	};
}

/**
 * Stores a run, judges it for every merc in from the start on every board it
 * counts on, and keeps their personal bests and the records feed. A run that
 * is already stored answers what it answered the first time.
 */
export async function submitTimedRun(
	db: Db,
	run: TimedRunSubmission,
	seasonId: string,
	now: Date
): Promise<SubmitResult> {
	const id = `${run.serverId}:${run.runId}`;
	const runs = db.collection<StoredTimedRun>(TIMED_RUNS);
	const known = await runs.findOne({ _id: id });
	if (known) {
		return storedAnswer(known);
	}
	const finishers = timedRunFinishers(run);
	const finishedAt = new Date(run.finishedAt).toISOString();
	const squad: StoredSquadMember[] = run.squad.map((merc) => ({
		className: merc.className,
		displayName: displayNameOf(merc),
		fromStart: merc.fromStart,
		steamId: merc.steamId,
	}));
	const stored: StoredTimedRun = {
		_id: id,
		category: timerSizeCategory(finishers.length),
		finishedAt,
		mapId: run.mapId,
		missionId: run.missionId,
		outcomes: null,
		receivedAt: now,
		seasonId,
		serverId: run.serverId,
		serverRunId: run.runId,
		splitsMs: [...run.splitsMs],
		squad,
		startWave: run.startWave,
		timeMs: run.durationMs,
		track: run.track,
	};
	try {
		await runs.insertOne(stored);
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		const raced = await runs.findOne({ _id: id });
		if (raced) {
			return storedAnswer(raced);
		}
		throw error;
	}

	const boards = timerCategoriesForSquad(finishers.length).flatMap((category) =>
		periods(seasonId).map(
			(period): TimerBoardKey => ({
				category,
				missionId: run.missionId,
				period,
				track: run.track,
			})
		)
	);
	// Each board has its own personal bests, so the boards are judged at once.
	const judged = await Promise.all(
		boards.map((board) => judgeBoard(db, stored, board, now))
	);
	await writeFeed(db, stored, judged, now);
	const outcomes = judged.flatMap((entry) => entry.outcomes);
	await runs.updateOne({ _id: id }, { $set: { outcomes } });
	return { answer: { accepted: true, outcomes, runId: id }, repeat: false };
}

// Reads.

/** Board reads one player page runs at the same time. */
const PLAYER_READS_AT_ONCE = 8;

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
	const personalBests = await mapLimited(
		allTime,
		PLAYER_READS_AT_ONCE,
		async (doc): Promise<TimerPersonalBest> => {
			const standing = await placeOnBoard(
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
	you: string | undefined
): Promise<TimerBoard> {
	const ranked = await readBoard(db, board);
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

export async function readTimerRanking(
	db: Db,
	period: string,
	page: { limit: number; offset: number },
	you: string | undefined
): Promise<TimerRanking> {
	const rows = await readRankingRows(db, period);
	return {
		period,
		ranked: rows.length,
		rows: rows.slice(page.offset, page.offset + page.limit),
		you: you ? (rows.find((row) => row.steamId === you) ?? null) : null,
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

const TRACK_ORDER = new Map<TimerTrack, number>(
	TIMER_TRACKS.map((track, index) => [track, index])
);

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
		const catalog = CATALOG.get(board.missionId);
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
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const [held, [record]] = await Promise.all([
		pbs.findOne({ ...boardFilter(board), runId }),
		pbs.find(boardFilter(board)).sort(BOARD_ORDER).limit(1).toArray(),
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
			timeMs: record.timeMs,
		};
	}
	const place = held ? (await placeOnBoard(db, board, held)).place : null;
	return {
		category,
		finishedAt: run.finishedAt,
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
	const pbs = db.collection<StoredTimerPb>(TIMER_PBS);
	const topRun = async (key: TimerBoardKey) => {
		const [top] = await pbs
			.find(boardFilter(key))
			.sort(BOARD_ORDER)
			.limit(1)
			.toArray();
		if (!top) {
			return null;
		}
		const run = (await readRuns(db, [top.runId])).get(top.runId);
		const members = run
			? run.squad.filter((merc) => merc.fromStart)
			: [{ displayName: top.displayName }];
		return {
			displayName: squadName(members),
			splitsMs: top.splitsMs,
			timeMs: top.timeMs,
		};
	};
	const [record, seasonRecord, mine, seasonMine] = await Promise.all([
		topRun(allBoard),
		topRun(seasonBoard),
		steamIds.length > 0
			? pbs
					.find({
						_id: { $in: steamIds.map((steamId) => pbId(steamId, allBoard)) },
					})
					.toArray()
			: Promise.resolve([]),
		steamIds.length > 0
			? pbs
					.find({
						_id: {
							$in: steamIds.map((steamId) => pbId(steamId, seasonBoard)),
						},
					})
					.toArray()
			: Promise.resolve([]),
	]);
	const mineById = new Map(mine.map((doc) => [doc.steamId, doc]));
	const seasonById = new Map(seasonMine.map((doc) => [doc.steamId, doc]));
	const mercs = await Promise.all(
		steamIds.map(async (steamId) => {
			const pb = mineById.get(steamId);
			const place = pb ? (await placeOnBoard(db, allBoard, pb)).place : null;
			return {
				personalBestMs: pb?.timeMs ?? null,
				personalBestSplitsMs: pb?.splitsMs ?? [],
				place,
				seasonBestMs: seasonById.get(steamId)?.timeMs ?? null,
				steamId,
			};
		})
	);
	return { category: "any", mercs, missionId, record, seasonRecord, track };
}

/**
 * Indexes for the timer boards. The server creates them in the background
 * at start, like the other read indexes. A personal best's `_id` is already
 * unique per merc, board and period; the unique index below says so for
 * anyone reading the collection.
 */
export const ensureTimerIndexes = Effect.gen(function* () {
	const database = yield* Database;
	const [, failed] = yield* Effect.partition(
		[
			database.run((db) =>
				db.collection(TIMER_PBS).createIndex(
					{
						category: 1,
						missionId: 1,
						period: 1,
						steamId: 1,
						track: 1,
					},
					{ unique: true }
				)
			),
			database.run((db) => db.collection(TIMER_PBS).createIndex(BOARD_INDEX)),
			database.run((db) =>
				db.collection(TIMER_PBS).createIndex({ category: 1, period: 1 })
			),
			database.run((db) => db.collection(TIMER_PBS).createIndex(PLAYER_INDEX)),
			database.run((db) => db.collection(TIMER_PBS).createIndex({ runId: 1 })),
			database.run((db) =>
				db.collection(TIMER_FEED).createIndex({ createdAt: -1 })
			),
		],
		(createIndex) => createIndex,
		{ concurrency: "unbounded" }
	);
	if (failed.length > 0) {
		yield* Effect.logWarning(
			`Renown could not create ${failed.length} timer indexes`
		);
	}
});
