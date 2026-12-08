"use client";

// One board: a mission on one track, for one squad size and one period.
// The world record and the season record on top, then every run that is a
// merc's personal best, fastest first, like a timer server's !top.
//
// The parts: records-board-head.tsx (title and tracks), records-board-runs.tsx
// (a run, a top time, the podium), records-board-rows.tsx (the list).

import {
	TIMER_ALL_TIME,
	TIMER_CATEGORIES,
	TIMER_CATEGORY_LABELS,
	type TimerBoard,
	type TimerCategory,
} from "@renown/game-data";

import {
	BOARD_PAGE_SIZE,
	parseTimerBoard,
	periodInLine,
	periodLabel,
	recordsHref,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { Podium } from "./podium";
import { BoardHead } from "./records-board-head";
import {
	type BoardRoute,
	boardPath,
	fallbackTitle,
} from "./records-board-route";
import { BoardRows } from "./records-board-rows";
import { TopRun, useBoardLooks } from "./records-board-runs";
import {
	RecordsLoading,
	type RecordsShared,
	RecordsTab,
	RecordsUnavailable,
} from "./records-parts";
import { EmptyState, formatNumber, Rule } from "./shared";

export function RecordsBoard({
	route,
	shared,
}: {
	route: BoardRoute;
	shared: RecordsShared;
}) {
	const { index, seasonId } = shared;
	const offset = (route.page - 1) * BOARD_PAGE_SIZE;
	const ready = index.status === "ready";
	const board = useTimerAnswer(
		ready ? boardPath(route, route.period, offset, BOARD_PAGE_SIZE) : null,
		parseTimerBoard
	);
	const record = useTimerAnswer(
		ready ? boardPath(route, TIMER_ALL_TIME, 0, 1) : null,
		parseTimerBoard
	);
	const season = useTimerAnswer(
		ready && seasonId ? boardPath(route, seasonId, 0, 1) : null,
		parseTimerBoard
	);
	const looks = useBoardLooks([
		...((board.data ?? board.previous)?.rows ?? []),
		(board.data ?? board.previous)?.you,
		record.data?.rows[0],
		season.data?.rows[0],
	]);

	if (index.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}

	const summaries = index.data.missions.filter(
		(mission) => mission.missionId === route.missionId
	);
	const summary =
		summaries.find((mission) => mission.track === route.track) ?? null;
	const title = summary?.title ?? fallbackTitle(route.missionId);
	// While another page or filter loads, the last one stays, dimmed.
	const shown: TimerBoard | null = board.data ?? board.previous;
	const firstLoad = board.status === "loading" && !shown;
	const you = shared.mySteamId;
	const yourRun = shown?.you ?? null;
	const periods = [TIMER_ALL_TIME, seasonId];
	const categoryWord =
		route.category === "any"
			? ""
			: ` (${TIMER_CATEGORY_LABELS[route.category]})`;

	return (
		<>
			<BoardHead
				route={route}
				summaries={summaries}
				summary={summary}
				title={title}
			/>

			<section aria-label="Top times" className="rc-tops">
				<TopRun
					empty="No time yet, be the first"
					kind="record"
					label={`World record${categoryWord}`}
					looks={looks}
					row={record.data?.rows[0] ?? null}
					you={you}
				/>
				<TopRun
					empty="No time this season yet"
					kind="season"
					label={`${periodLabel(seasonId, shared.season)} record${categoryWord}`}
					looks={looks}
					row={season.data?.rows[0] ?? null}
					you={you}
				/>
				{shared.authenticated ? (
					<TopRun
						empty="No time on this board yet"
						kind="you"
						label={`Your best, ${periodInLine(route.period, shared.season)}`}
						looks={looks}
						row={yourRun}
						you={you}
					/>
				) : null}
			</section>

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
				<div className="rc-controls">
					<div aria-label="Squad size" className="rn-picks" role="tablist">
						{TIMER_CATEGORIES.map((category: TimerCategory) => (
							<RecordsTab
								href={recordsHref({ ...route, category, page: 1 })}
								key={category}
								label={TIMER_CATEGORY_LABELS[category]}
								on={route.category === category}
							/>
						))}
					</div>
					<div aria-label="Period" className="rn-picks" role="tablist">
						{periods.map((period) => (
							<RecordsTab
								href={recordsHref({ ...route, page: 1, period })}
								key={period}
								label={periodLabel(period, shared.season)}
								on={route.period === period}
							/>
						))}
					</div>
				</div>

				{/* Before the first answer: an empty podium on page one. */}
				{firstLoad && route.page === 1 ? <Podium entries={[]} loading /> : null}
				{firstLoad && route.page !== 1 ? <RecordsLoading /> : null}
				{board.status === "error" || board.status === "offline" ? (
					<RecordsUnavailable status={board.status} />
				) : null}
				{board.status === "missing" ? (
					<EmptyState title="No time yet, be the first">
						Clear this mission on a Renown server and your squad's time opens
						the board.
					</EmptyState>
				) : null}
				{shown && board.status !== "missing" && board.status !== "error" ? (
					<BoardRows
						board={shown}
						loading={board.status === "loading"}
						looks={looks}
						route={route}
						season={shared.season}
						you={you}
					/>
				) : null}
			</section>
		</>
	);
}
