"use client";

// Completionists, on the side of Records > Leaderboards: the mercs who
// cleared the most of the missions in rotation now (game-data
// completionists.ts), "12 / 14" with a Full clear mark for those who cleared
// them all. A board (board-gate.tsx) of the runs kind: left out whole while
// it has no rows. Its note says what it ranks, as the Gauntlet board's does.

import {
	COMPLETIONISTS_LIMIT,
	type CompletionistsAnswer,
} from "@renown/game-data";

import { useTimeZone } from "@/lib/time-zone/store";
import { Board } from "../board-gate";
import { timeAgo } from "../timer-view";
import { PlaceCoin } from "./records-parts";
import { Rule } from "./shared";

/** The board. Times are told from when the API ranked it. */
export function CompletionistsBoard({
	board,
}: {
	board: CompletionistsAnswer;
}) {
	const zone = useTimeZone();
	const now = Date.parse(board.generatedAt);
	return (
		<Board kind="runs" rows={board.rows}>
			<section
				aria-label="Completionists"
				className="sv-done"
				data-testid="completionists-board"
			>
				<Rule
					note={`Top ${COMPLETIONISTS_LIMIT} by missions cleared this rotation`}
				>
					Completionists
				</Rule>
				<ol className="rn-rows">
					{board.rows.map((row) => (
						<li
							className={`rn-row sv-done__row ${row.full ? "is-full" : ""}`}
							key={row.steamId}
						>
							<PlaceCoin place={row.rank} />
							<span className="rn-row__name">
								{row.displayName}
								<small>
									{`${row.full ? "All cleared" : "Last clear"} · ${timeAgo(
										row.lastClearAt,
										now,
										zone
									)}`}
								</small>
							</span>
							<span className="rn-row__value">
								{row.full ? (
									<span className="rn-tag rn-tag--gold sv-done__mark">
										Full clear
									</span>
								) : null}
								{`${row.cleared} / ${board.total}`}
								<small>missions</small>
							</span>
						</li>
					))}
				</ol>
			</section>
		</Board>
	);
}
