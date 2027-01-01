"use client";

// One board: a mission on one track, for one squad size and one period.
// The world record and the season record on top, then every run that is a
// merc's personal best, fastest first, like a timer server's !top.
//
// The parts: records-board-head.tsx (title and tracks), records-board-runs.tsx
// (a run, a top time, the podium), records-board-rows.tsx (the list),
// records-waves.tsx (each run wave by wave, and the wave records),
// records-invalid.tsx (the runs that do not count, behind a switch),
// records-held.tsx (they show together, once their answers are in).

import {
	pickerShown,
	TIMER_ALL_TIME,
	TIMER_CATEGORY_LABELS,
	type TimerBoard,
	type TimerBoardRow,
	type TimerWaveRecords,
	timedSummaries,
} from "@renown/game-data";
import { boardPicksRead } from "../board-entities-store";
import { Board, useBoardsShown } from "../board-gate";
import { sharedLoad, useShared, useSharedFailed } from "../shared-answer";
import {
	BOARD_PAGE_SIZE,
	parseTimerBoard,
	periodInLine,
	periodLabel,
	recordsHref,
} from "../timer-view";
import { parseWaveRecords, waveRecordsPath } from "../timer-waves";
import { useTimerAnswer } from "../use-timer";
import { BoardHead } from "./records-board-head";
import {
	type BoardChoices,
	type BoardRoute,
	boardChoices,
	boardPath,
	boardTrack,
	fallbackTitle,
	lastPageInstead,
	pastSeasonOf,
} from "./records-board-route";
import { BoardRows } from "./records-board-rows";
import { type BoardLooks, TopRun, useBoardLooks } from "./records-board-runs";
import { HeldBlocks, keptAnswer } from "./records-held";
import { InvalidRuns, InvalidSwitch, useShowInvalid } from "./records-invalid";
import { type RecordsShared, RecordsTab } from "./records-parts";
import {
	firstWait,
	RecordsWait,
	retryFailed,
	type WaitLoad,
	waits,
} from "./records-wait";
import { WaveRecordsBoard, WaveSplits } from "./records-waves";
import { RegionEmpty, RegionPicker } from "./region-filter";
import { formatNumber, Rule } from "./shared";

/** A board page: the wait for the mission's times and picks, then the board
 *  on choices that hold a time; nothing for a mission that has none. */
export function RecordsBoard({
	route: asked,
	shared,
}: {
	route: BoardRoute;
	shared: RecordsShared;
}) {
	const timed = timedSummaries(shared.index.data);
	const track = boardTrack(asked, timed);
	const read = track
		? boardPicksRead(
				asked.missionId,
				track,
				pastSeasonOf(asked.period, shared.seasonId)
			)
		: null;
	const picks = useShared(read);
	const failed = useSharedFailed(read);
	const choices =
		track && picks.answered && picks.value
			? boardChoices({ ...asked, track }, timed, picks.value, shared.seasonId)
			: null;
	if (choices) {
		return <BoardScreen choices={choices} shared={shared} />;
	}
	const wait = firstWait(
		shared.index,
		sharedLoad(read, picks.answered || !track, failed)
	);
	return <RecordsWait load={wait} what="this board" />;
}

function BoardScreen({
	choices,
	shared,
}: {
	choices: BoardChoices;
	shared: RecordsShared;
}) {
	const { route } = choices;
	const { index, seasonId } = shared;
	// While another page or filter loads, the last one stays, dimmed.
	const { load, loading, page, shown } = useBoardPage(route);
	// The world record and the season record stay everyone's.
	const world = { ...route, region: undefined };
	const record = useTimerAnswer(
		boardPath(world, TIMER_ALL_TIME, 0, 1),
		parseTimerBoard
	);
	const seasonHeld = choices.periods.includes(seasonId);
	const season = useTimerAnswer(
		seasonHeld ? boardPath(world, seasonId, 0, 1) : null,
		parseTimerBoard
	);
	const waves = useBoardWaves(route);
	const { waveRecords } = waves;
	const showInvalid = useShowInvalid();
	const topsLoading =
		record.status === "loading" || (seasonHeld && season.status === "loading");
	// The last top times stay too, so the pickers under them do not move
	// under the pointer.
	const recordRow = keptAnswer(record)?.rows[0] ?? null;
	const seasonRow = seasonHeld ? (keptAnswer(season)?.rows[0] ?? null) : null;
	const periodRecordMs = periodRecordOf(
		route.period,
		seasonId,
		record.data,
		season.data
	);
	const looks = useBoardLooks([
		...(shown?.rows ?? []),
		shown?.you,
		recordRow,
		seasonRow,
		...(waveRecords?.waves ?? []),
	]);

	const summaries = timedSummaries(index.data).filter(
		(mission) => mission.missionId === route.missionId
	);
	const summary =
		summaries.find((mission) => mission.track === route.track) ?? null;
	const title = summary?.title ?? fallbackTitle(route.missionId);
	const you = shared.mySteamId;
	const yourRun = shown?.you ?? null;
	// With no list on screen, one "Try again" asks for all that failed.
	const wait: WaitLoad | null =
		shown === null && waits(load)
			? {
					retry: retryFailed([load, record, season, ...waves.loads]),
					status: load.status,
				}
			: null;

	return (
		<>
			<BoardHead
				route={route}
				summaries={summaries}
				summary={summary}
				title={title}
			/>

			<HeldBlocks ready={!(loading || topsLoading || waves.loading)}>
				<TopTimes
					loading={topsLoading}
					looks={looks}
					route={route}
					rows={{
						record: recordRow,
						season: seasonRow,
						you: yourRun,
					}}
					season={shared.season}
					seasonId={seasonId}
					sumOfBestMs={waves.allTimeSumMs}
					you={you}
				/>

				{/* A picked region keeps its board, and the picker, with no rows. */}
				<Board kind="timer" rows={route.region || wait ? 1 : shown?.rows}>
					<section aria-label="Leaderboard">
						<Rule
							note={
								shown
									? `${formatNumber(shown.finishers)} merc${shown.finishers === 1 ? "" : "s"} · ${formatNumber(shown.total)} run${shown.total === 1 ? "" : "s"}`
									: undefined
							}
						>
							Leaderboard
						</Rule>
						<BoardPickers choices={choices} season={shared.season} />
						<RecordsWait load={wait} what="the leaderboard" />
						{shown ? (
							<BoardRows
								board={shown}
								loading={loading}
								looks={looks}
								route={{ ...route, page }}
								you={you}
							/>
						) : null}
						{route.region && !loading && shown?.total === 0 ? (
							<RegionEmpty region={route.region} />
						) : null}
						{showInvalid ? <InvalidRuns route={route} you={you} /> : null}
					</section>
					{shown ? (
						<WaveSplits
							looks={looks}
							records={waveRecords}
							rows={shown.rows}
							you={you}
						/>
					) : null}
				</Board>

				<WaveRecordsBoard
					looks={looks}
					recordMs={periodRecordMs}
					records={waveRecords}
					you={you}
				/>
			</HeldBlocks>
		</>
	);
}

/** The page of the board the route asks for; past the end, the last page. */
function useBoardPage(route: BoardRoute): {
	load: WaitLoad;
	loading: boolean;
	page: number;
	shown: TimerBoard | null;
} {
	const pathOf = (page: number) =>
		boardPath(
			route,
			route.period,
			(page - 1) * BOARD_PAGE_SIZE,
			BOARD_PAGE_SIZE
		);
	const asked = useTimerAnswer(pathOf(route.page), parseTimerBoard);
	const askedShown = keptAnswer(asked);
	const lastPage = lastPageInstead(askedShown);
	const last = useTimerAnswer(
		lastPage === null ? null : pathOf(lastPage),
		parseTimerBoard
	);
	const loading = asked.status === "loading";
	if (lastPage === null) {
		return { load: asked, loading, page: route.page, shown: askedShown };
	}
	return {
		load: firstWait(asked, last) ?? last,
		loading: loading || last.status === "loading",
		page: loading ? route.page : lastPage,
		shown: keptAnswer(last),
	};
}

/** The record time of the period the wave records are of: all time, the
 *  running season, or none for an older season. */
function periodRecordOf(
	period: string,
	seasonId: string,
	record: TimerBoard | null,
	season: TimerBoard | null
): number | null {
	if (period === TIMER_ALL_TIME) {
		return record?.rows[0]?.timeMs ?? null;
	}
	return period === seasonId ? (season?.rows[0]?.timeMs ?? null) : null;
}

/** The wave records of the board's size and period, and the all-time sum of
 *  best that stands under the world record. */
function useBoardWaves(route: BoardRoute): {
	allTimeSumMs: number | null;
	loading: boolean;
	loads: readonly WaitLoad[];
	waveRecords: TimerWaveRecords | null;
} {
	const allTime = route.period === TIMER_ALL_TIME;
	const allTimeWaves = useTimerAnswer(
		waveRecordsPath(
			route.missionId,
			route.track,
			route.category,
			TIMER_ALL_TIME
		),
		parseWaveRecords
	);
	const periodWaves = useTimerAnswer(
		allTime
			? null
			: waveRecordsPath(
					route.missionId,
					route.track,
					route.category,
					route.period
				),
		parseWaveRecords
	);
	const waves = allTime ? allTimeWaves : periodWaves;
	return {
		allTimeSumMs: keptAnswer(allTimeWaves)?.sumOfBestMs ?? null,
		loading: allTimeWaves.status === "loading" || waves.status === "loading",
		loads: [allTimeWaves, periodWaves],
		waveRecords: waves.data,
	};
}

/** The world record, the season record and your best over the board: a
 *  card for each time held, and with none, no section. */
export function TopTimes({
	loading = false,
	looks,
	route,
	rows,
	season,
	seasonId,
	sumOfBestMs = null,
	you,
}: {
	/** Another squad size is on its way: these are the last one's. */
	loading?: boolean;
	looks: BoardLooks;
	route: BoardRoute;
	rows: Record<"record" | "season" | "you", TimerBoardRow | null>;
	/** The running season, to name the periods. */
	season: RecordsShared["season"];
	seasonId: string;
	/** The all-time wave records added up, under the world record. */
	sumOfBestMs?: number | null;
	you: string | null;
}) {
	const shown = useBoardsShown();
	const held = (["record", "season", "you"] as const).filter((kind) => {
		const row = rows[kind];
		return shown("timer", row ? [row] : []);
	});
	if (held.length === 0) {
		return null;
	}
	const categoryWord =
		route.category === "any"
			? ""
			: ` (${TIMER_CATEGORY_LABELS[route.category]})`;
	const labels = {
		record: `World record${categoryWord}`,
		season: `${periodLabel(seasonId, season)} record${categoryWord}`,
		you: `Your best, ${periodInLine(route.period, season)}`,
	};
	return (
		<section
			aria-label="Top times"
			className="rc-tops"
			data-loading={loading || undefined}
		>
			{held.map((kind) => (
				<TopRun
					key={kind}
					kind={kind}
					label={labels[kind]}
					looks={looks}
					row={rows[kind]}
					sumOfBestMs={kind === "record" ? sumOfBestMs : null}
					you={you}
				/>
			))}
		</section>
	);
}

/** The squad sizes and periods that hold a time, the region, and the switch
 *  for invalid runs; a picker with one option gives way, and the board's own words say
 *  which it is. */
function BoardPickers({
	choices,
	season,
}: {
	choices: BoardChoices;
	season: RecordsShared["season"];
}) {
	const { route } = choices;
	const categories = pickerShown(choices.categories);
	const periods = pickerShown(choices.periods);
	return (
		<div className="rc-controls">
			{categories ? (
				<div aria-label="Squad size" className="rn-picks" role="tablist">
					{choices.categories.map((category) => (
						<RecordsTab
							href={recordsHref({ ...route, category, page: 1 })}
							key={category}
							label={TIMER_CATEGORY_LABELS[category]}
							on={route.category === category}
						/>
					))}
				</div>
			) : null}
			{periods ? (
				<div aria-label="Period" className="rn-picks" role="tablist">
					{choices.periods.map((period) => (
						<RecordsTab
							href={recordsHref({ ...route, page: 1, period })}
							key={period}
							label={periodLabel(period, season)}
							on={route.period === period}
						/>
					))}
				</div>
			) : null}
			<RegionPicker />
			<InvalidSwitch />
		</div>
	);
}
