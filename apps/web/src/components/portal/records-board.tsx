"use client";

// One board: a mission on one track, for one squad size and one period.
// The world record and the season record on top, then every run that is a
// merc's personal best, fastest first, like a timer server's !top.
//
// The parts: records-board-head.tsx (title and tracks), records-board-runs.tsx
// (a run, a top time, the podium), records-board-rows.tsx (the list),
// records-waves.tsx (each run wave by wave, and the wave records).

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
import { useShared } from "../shared-answer";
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
} from "./records-board-route";
import { BoardRows } from "./records-board-rows";
import { type BoardLooks, TopRun, useBoardLooks } from "./records-board-runs";
import { type RecordsShared, RecordsTab } from "./records-parts";
import { WaveRecordsBoard, WaveSplits } from "./records-waves";
import { formatNumber, Rule } from "./shared";

/** A board page: nothing until the mission's times and picks are known
 *  (closed until proven), then the board on choices that hold a time. */
export function RecordsBoard({
	route: asked,
	shared,
}: {
	route: BoardRoute;
	shared: RecordsShared;
}) {
	const timed = timedSummaries(shared.index.data);
	const track = boardTrack(asked, timed);
	const picks = useShared(
		track ? boardPicksRead(asked.missionId, track) : null
	);
	const choices =
		track && picks.answered && picks.value
			? boardChoices({ ...asked, track }, timed, picks.value, shared.seasonId)
			: null;
	return choices ? <BoardScreen choices={choices} shared={shared} /> : null;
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
	const offset = (route.page - 1) * BOARD_PAGE_SIZE;
	const board = useTimerAnswer(
		boardPath(route, route.period, offset, BOARD_PAGE_SIZE),
		parseTimerBoard
	);
	const record = useTimerAnswer(
		boardPath(route, TIMER_ALL_TIME, 0, 1),
		parseTimerBoard
	);
	const season = useTimerAnswer(
		choices.periods.includes(seasonId)
			? boardPath(route, seasonId, 0, 1)
			: null,
		parseTimerBoard
	);
	const { allTimeSumMs, waveRecords } = useBoardWaves(route);
	const periodRecordMs = periodRecordOf(
		route.period,
		seasonId,
		record.data,
		season.data
	);
	const looks = useBoardLooks([
		...((board.data ?? board.previous)?.rows ?? []),
		(board.data ?? board.previous)?.you,
		record.data?.rows[0],
		season.data?.rows[0],
		...(waveRecords?.waves ?? []),
	]);

	const summaries = timedSummaries(index.data).filter(
		(mission) => mission.missionId === route.missionId
	);
	const summary =
		summaries.find((mission) => mission.track === route.track) ?? null;
	const title = summary?.title ?? fallbackTitle(route.missionId);
	// While another page or filter loads, the last one stays, dimmed.
	const shown: TimerBoard | null =
		board.status === "ready" || board.status === "loading"
			? (board.data ?? board.previous)
			: null;
	const you = shared.mySteamId;
	const yourRun = shown?.you ?? null;

	return (
		<>
			<BoardHead
				route={route}
				summaries={summaries}
				summary={summary}
				title={title}
			/>

			<TopTimes
				looks={looks}
				route={route}
				rows={{
					record: record.data?.rows[0] ?? null,
					season: season.data?.rows[0] ?? null,
					you: yourRun,
				}}
				season={shared.season}
				seasonId={seasonId}
				sumOfBestMs={allTimeSumMs}
				you={you}
			/>

			<Board kind="timer" rows={shown?.rows}>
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
					{shown ? (
						<BoardRows
							board={shown}
							loading={board.status === "loading"}
							looks={looks}
							route={route}
							you={you}
						/>
					) : null}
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
		</>
	);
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
	waveRecords: TimerWaveRecords | null;
} {
	const allTime = route.period === TIMER_ALL_TIME;
	const waves = useTimerAnswer(
		waveRecordsPath(route.missionId, route.track, route.category, route.period),
		parseWaveRecords
	);
	const allTimeWaves = useTimerAnswer(
		allTime
			? null
			: waveRecordsPath(
					route.missionId,
					route.track,
					route.category,
					TIMER_ALL_TIME
				),
		parseWaveRecords
	);
	return {
		allTimeSumMs: (allTime ? waves : allTimeWaves).data?.sumOfBestMs ?? null,
		waveRecords: waves.data,
	};
}

/** The world record, the season record and your best over the board: a
 *  card for each time held, and with none, no section. */
export function TopTimes({
	looks,
	route,
	rows,
	season,
	seasonId,
	sumOfBestMs = null,
	you,
}: {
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
		<section aria-label="Top times" className="rc-tops">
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

/** The squad sizes and periods that hold a time; a picker with one option
 *  gives way, and the board's own words say which it is. */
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
	if (!(categories || periods)) {
		return null;
	}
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
		</div>
	);
}
