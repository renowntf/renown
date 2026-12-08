"use client";

// The list of a board: its three fastest on the podium, the rest from fourth
// on, your own run pinned under them when it is on another page, and the
// pager.

import {
	type SeasonConfig,
	TIMER_ALL_TIME,
	TIMER_CATEGORY_LABELS,
	type TimerBoard,
} from "@renown/game-data";
import { useContext } from "react";

import { BOARD_PAGE_SIZE, periodInLine, recordsHref } from "../timer-view";
import type { BoardRoute } from "./records-board-route";
import { type BoardLooks, BoardPodium, BoardRow } from "./records-board-runs";
import { Pager, RecordsNav } from "./records-parts";
import { EmptyState } from "./shared";

/** The rows of a board, with your own run pinned under them. */
export function BoardRows({
	board,
	loading,
	looks,
	route,
	season,
	you,
}: {
	board: TimerBoard;
	loading: boolean;
	looks?: BoardLooks;
	route: BoardRoute;
	/** The running season, to name the period. */
	season: Pick<SeasonConfig, "id" | "label">;
	you: string | null;
}) {
	const navigate = useContext(RecordsNav);
	if (board.rows.length === 0) {
		return (
			<EmptyState title="No time yet, be the first">
				{route.category === "any" && route.period === TIMER_ALL_TIME
					? "Clear this mission on a Renown server and your squad's time opens the board."
					: `Nobody has a ${TIMER_CATEGORY_LABELS[route.category].toLowerCase()} time here for ${periodInLine(route.period, season)}.`}
			</EmptyState>
		);
	}
	const yourRun = board.you;
	const youShown =
		yourRun !== null && board.rows.some((row) => row.runId === yourRun.runId);
	const pages = Math.max(1, Math.ceil(board.total / BOARD_PAGE_SIZE));
	// The first page stands its three fastest runs on the podium and the list
	// carries on from fourth. Places decide, not the page number, so a page
	// that is still loading never stands 26th on the podium.
	const podium = board.rows.filter((row) => row.place <= 3).slice(0, 3);
	const rest = board.rows.filter((row) => !podium.includes(row));
	return (
		<>
			{podium.length > 0 ? (
				<BoardPodium looks={looks} rows={podium} you={you} />
			) : null}
			{rest.length > 0 ? (
				<>
					<div aria-hidden="true" className="rc-colhead rc-run">
						<span>Squad</span>
						<span>Time</span>
						<span className="rc-hide-phone">Gap</span>
						<span className="rc-hide-phone">Points</span>
						<span className="rc-hide-phone">Date</span>
					</div>
					<ol className="rn-rows" data-loading={loading} start={rest[0]?.place}>
						{rest.map((row) => (
							<li key={row.runId}>
								<BoardRow looks={looks} row={row} you={you} />
							</li>
						))}
					</ol>
				</>
			) : null}
			{yourRun && !youShown ? (
				<div className="rc-pinned">
					<p>Your best</p>
					<BoardRow looks={looks} row={yourRun} you={you} />
				</div>
			) : null}
			<Pager
				onPage={(page) => navigate?.(recordsHref({ ...route, page }))}
				page={route.page}
				pages={pages}
			/>
		</>
	);
}
