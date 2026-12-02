// Timed mission records of the mock API (see dev-mock-api.ts). EXAMPLE DATA
// ONLY: every merc, run and time here is made up for previews, built the
// same way each time from a fixed seed. Nothing of it may reach the app.
//
//   MOCK_TIMER=closed   answer 404, as an API from before timed records does
//   MOCK_TIMER=empty    the boards exist but nobody has a time yet
//
// Six example missions on up to three tracks each, about 125 example runs
// over the last 50 days, and 61 example mercs. Season 0 started 30 days ago,
// so the all-time boards and the Season 0 boards differ. The signed-in
// example merc ("Example Merc") is in about one run in twelve, a little slower than most.

import type {
	TimerBoard,
	TimerBoardRow,
	TimerCategory,
	TimerFeedEntry,
	TimerFeedKind,
	TimerIndex,
	TimerMissionSummary,
	TimerPersonalBest,
	TimerPlayer,
	TimerRanking,
	TimerRankingRow,
	TimerRunDetail,
	TimerSquadMember,
	TimerTrack,
} from "../packages/game-data/src/index";
import {
	compareTimedRuns,
	isTimerCategory,
	isTimerTrack,
	MVM_MISSIONS,
	mergeBestSegments,
	TIMER_ALL_TIME,
	TIMER_TRACKS,
	timerPoints,
	timerSizeCategory,
	timerTierForPlace,
} from "../packages/game-data/src/index";

const SEASON_ID = "season-0";
const NOW = Date.now();
const DAY = 86_400_000;
/** Season 0 began 30 days ago in this example world. */
const SEASON_START = NOW - 30 * DAY;
const mode = process.env.MOCK_TIMER ?? "open";

const ME: TimerSquadMember = {
	displayName: "Example Merc",
	fromStart: true,
	steamId: "76561198000000001",
};

const CLASSES = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demo",
	"Heavy",
	"Engie",
	"Medic",
	"Sniper",
	"Spy",
];

/** 60 example mercs, plus the signed-in example merc. */
const MERCS: TimerSquadMember[] = Array.from({ length: 60 }, (_, index) => {
	const round = Math.floor(index / CLASSES.length);
	return {
		displayName: `Example ${CLASSES[index % CLASSES.length]}${round > 0 ? ` ${round + 1}` : ""}`,
		fromStart: true,
		steamId: `765611980000001${String(index).padStart(2, "0")}`,
	};
});

/** Example boards: a mission from the catalog and how many runs each track has. */
const BOARDS: {
	popfile: string;
	runs: Partial<Record<TimerTrack, number>>;
}[] = [
	{ popfile: "mvm_decoy", runs: { blitz: 6, elite: 4, mission: 70 } },
	{ popfile: "mvm_coaltown_advanced", runs: { blitz: 5, mission: 9 } },
	{ popfile: "mvm_mannworks_advanced", runs: { elite: 3, mission: 8 } },
	{ popfile: "mvm_bigrock_advanced2", runs: { blitz: 0, mission: 6 } },
	{ popfile: "mvm_mannhattan", runs: { elite: 0, mission: 7 } },
	{ popfile: "mvm_rottenburg", runs: { blitz: 4, elite: 2, mission: 7 } },
];

interface Route {
	mapId: string;
	missionId: string;
	startWave: number;
	title: string;
	track: TimerTrack;
	/** Waves on this route. */
	waves: number;
}

interface Run {
	at: number;
	missionId: string;
	runId: string;
	splitsMs: number[];
	squad: TimerSquadMember[];
	track: TimerTrack;
}

/** The same example numbers on every start (a Park-Miller generator). */
function seeded(seed: number): () => number {
	let state = seed % 2_147_483_647;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
}

const random = seeded(20_261_128);

function pick<T>(items: readonly T[]): T {
	return items[Math.floor(random() * items.length)] as T;
}

function squadSize(): number {
	const roll = random();
	if (roll < 0.16) {
		return 1;
	}
	if (roll < 0.36) {
		return 2;
	}
	if (roll < 0.7) {
		return 3 + Math.floor(random() * 2);
	}
	return 5 + Math.floor(random() * 2);
}

const ROUTES: Route[] = BOARDS.flatMap((board) => {
	const mission = MVM_MISSIONS.find((entry) => entry.popfile === board.popfile);
	if (!mission) {
		throw new Error(`Example mission is not in the catalog: ${board.popfile}`);
	}
	return TIMER_TRACKS.filter((track) => track in board.runs).map((track) => {
		const startWave = track === "blitz" ? Math.max(1, mission.waves - 2) : 1;
		return {
			mapId: mission.mapId,
			missionId: board.popfile,
			startWave,
			title: mission.name,
			track,
			waves: mission.waves - startWave + 1,
		};
	});
});

function routeOf(missionId: string, track: TimerTrack): Route | undefined {
	return ROUTES.find(
		(route) => route.missionId === missionId && route.track === track
	);
}

function makeRuns(): Run[] {
	if (mode === "empty") {
		return [];
	}
	const runs: Run[] = [];
	let serial = 100;
	for (const board of BOARDS) {
		for (const [track, count = 0] of Object.entries(board.runs) as [
			TimerTrack,
			number,
		][]) {
			const route = routeOf(board.popfile, track);
			if (!route) {
				continue;
			}
			const perWave =
				(track === "blitz" ? 168_000 : 132_000) *
				(track === "elite" ? 1.24 : 1);
			for (let index = 0; index < count; index += 1) {
				// Later runs are a little faster, so records fall over time.
				const progress = count > 1 ? index / (count - 1) : 1;
				const at =
					NOW - 50 * DAY + progress * 49.6 * DAY + random() * 0.4 * DAY;
				// The signed-in example merc is in some runs, a little slower.
				const withMe = random() < 0.08;
				const pace = withMe ? 1.05 : 1;
				let elapsed = 0;
				const splitsMs = Array.from({ length: route.waves }, () => {
					elapsed += Math.round(
						perWave * pace * (0.88 + random() * 0.24) * (1 - 0.04 * progress)
					);
					return elapsed;
				});
				const size = squadSize();
				const members = new Map<string, TimerSquadMember>();
				if (withMe) {
					members.set(ME.steamId, ME);
				}
				while (members.size < size) {
					const merc = pick(MERCS);
					members.set(merc.steamId, { ...merc, fromStart: true });
				}
				const squad = [...members.values()];
				// Sometimes a merc joined after the first wave.
				if (squad.length > 2 && random() < 0.25) {
					const late = squad.at(-1);
					if (late && late.steamId !== ME.steamId) {
						squad[squad.length - 1] = { ...late, fromStart: false };
					}
				}
				serial += 1 + Math.floor(random() * 40);
				runs.push({
					at,
					missionId: board.popfile,
					runId: `example-chicago-0${1 + (serial % 3)}:${String(serial).padStart(6, "0")}`,
					splitsMs,
					squad,
					track,
				});
			}
		}
	}
	return runs.sort((a, b) => a.at - b.at);
}

const RUNS = makeRuns();

function finishedAt(run: Run): string {
	return new Date(run.at).toISOString();
}

function timeOf(run: Run): number {
	return run.splitsMs.at(-1) ?? 0;
}

function finishersOf(run: Run): TimerSquadMember[] {
	return run.squad.filter((merc) => merc.fromStart);
}

function inPeriod(run: Run, period: string): boolean {
	return period === TIMER_ALL_TIME || run.at >= SEASON_START;
}

function inCategory(run: Run, category: TimerCategory): boolean {
	return (
		category === "any" ||
		timerSizeCategory(finishersOf(run).length) === category
	);
}

interface Board {
	/** Each merc's best run here. */
	best: Map<string, Run>;
	route: Route;
	rows: TimerBoardRow[];
}

/** A board as the API keeps it: every merc's best run, each run once. */
function boardOf(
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
			place: index + 1,
			points: timerPoints(index + 1, best.size, route.waves),
			runId: run.runId,
			splitsMs: run.splitsMs,
			squad: run.squad,
			timeMs: timeOf(run),
		}));
	return { best, route, rows };
}

function rowOf(entry: Board, steamId: string): TimerBoardRow | null {
	const run = entry.best.get(steamId);
	return run
		? (entry.rows.find((row) => row.runId === run.runId) ?? null)
		: null;
}

function indexAnswer(signedIn: boolean): TimerIndex {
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

function rankingRows(period: string): TimerRankingRow[] {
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
		tierId: timerTierForPlace(position + 1, sorted.length).id,
	}));
}

function feedEntries(limit: number): TimerFeedEntry[] {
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

function playerAnswer(steamId: string): TimerPlayer | null {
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
		steamId,
	};
}

function runDetail(runId: string): TimerRunDetail | null {
	const run = RUNS.find((entry) => entry.runId === runId);
	const route = run ? routeOf(run.missionId, run.track) : undefined;
	if (!(run && route)) {
		return null;
	}
	const all = boardOf(run.missionId, run.track, "any", TIMER_ALL_TIME);
	return {
		category: "any",
		finishedAt: finishedAt(run),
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

function countParam(
	value: string | null,
	fallback: number,
	max: number
): number {
	const parsed = Number(value);
	return Number.isInteger(parsed) && parsed >= 0
		? Math.min(parsed, max)
		: fallback;
}

const PLAYER_PATH = /^\/players\/([^/]+)$/;
const RUN_PATH = /^\/runs\/([^/]+)$/;

function missing(error: string) {
	return { body: { error }, status: 404 };
}

/** Answers a timer request, or null when the path is another one. */
export function handleMockTimer(
	request: Request,
	signedIn: boolean
): { body: unknown; status: number } | null {
	const { pathname, searchParams } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/timer")) {
		return null;
	}
	if (mode === "closed") {
		return missing("Not in the mock API");
	}
	const path = pathname.slice("/api/renown/timer".length);
	if (path === "" || path === "/") {
		return { body: indexAnswer(signedIn), status: 200 };
	}
	if (path === "/recent") {
		return {
			body: {
				entries: feedEntries(countParam(searchParams.get("limit"), 20, 50)),
			},
			status: 200,
		};
	}
	if (path === "/board") {
		const missionId = searchParams.get("missionId") ?? "";
		const track = searchParams.get("track");
		const category = searchParams.get("category");
		const period = searchParams.get("period") || TIMER_ALL_TIME;
		const entry = boardOf(
			missionId,
			isTimerTrack(track) ? track : "mission",
			isTimerCategory(category) ? category : "any",
			period
		);
		if (!entry) {
			return missing("No such board");
		}
		const offset = countParam(searchParams.get("offset"), 0, 10_000);
		const limit = countParam(searchParams.get("limit"), 25, 100) || 25;
		const answer: TimerBoard = {
			category: isTimerCategory(category) ? category : "any",
			finishers: entry.best.size,
			missionId,
			period,
			rows: entry.rows.slice(offset, offset + limit),
			total: entry.rows.length,
			track: entry.route.track,
			you: signedIn ? rowOf(entry, ME.steamId) : null,
		};
		return { body: answer, status: 200 };
	}
	if (path === "/ranking") {
		const period = searchParams.get("period") || TIMER_ALL_TIME;
		const rows = rankingRows(period);
		const offset = countParam(searchParams.get("offset"), 0, 10_000);
		const limit = countParam(searchParams.get("limit"), 50, 100) || 50;
		const answer: TimerRanking = {
			period,
			ranked: rows.length,
			rows: rows.slice(offset, offset + limit),
			you: signedIn
				? (rows.find((row) => row.steamId === ME.steamId) ?? null)
				: null,
		};
		return { body: answer, status: 200 };
	}
	const playerMatch = path.match(PLAYER_PATH);
	if (playerMatch) {
		const answer = playerAnswer(decodeURIComponent(playerMatch[1] ?? ""));
		return answer ? { body: answer, status: 200 } : missing("No timed runs");
	}
	const runMatch = path.match(RUN_PATH);
	if (runMatch) {
		const answer = runDetail(decodeURIComponent(runMatch[1] ?? ""));
		return answer ? { body: answer, status: 200 } : missing("No such run");
	}
	return missing("Not in the mock API");
}
