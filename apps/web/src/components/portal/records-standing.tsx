"use client";

// A merc's place in the ranking, on their records page (records-player.tsx).

import type { TimerRankingRow } from "@renown/game-data";
import { useState } from "react";

import { Board } from "../board-gate";
import { ordinal } from "../timer-view";
import { TierTag } from "./records-parts";
import { formatNumber } from "./shared";

/** The merc's place in the ranking: one box, a board of one row
 *  (board-gate.tsx), with a switch between all time and this season where
 *  they are ranked in both. How many records they hold is the line beside it
 *  (TimedLine): it counts every board, the ranking only the ranked ones, and
 *  two different counts read as a mistake. */
export function Standing({
	allTime,
	season,
	seasonName,
}: {
	allTime: TimerRankingRow | null;
	season: TimerRankingRow | null;
	seasonName: string;
}) {
	const [inSeason, setInSeason] = useState(false);
	const both = Boolean(allTime && season);
	const row = (inSeason ? season : allTime) ?? allTime ?? season;
	const shown = row === allTime ? "All time" : seasonName;
	return (
		<Board kind="timer" rows={row ? [row] : []}>
			<div className="rn-panel rc-standing">
				{both ? (
					<div aria-label="Ranking" className="rn-picks" role="tablist">
						<button
							aria-selected={!inSeason}
							className={inSeason ? "" : "is-on"}
							onClick={() => setInSeason(false)}
							role="tab"
							type="button"
						>
							All time
						</button>
						<button
							aria-selected={inSeason}
							className={inSeason ? "is-on" : ""}
							onClick={() => setInSeason(true)}
							role="tab"
							type="button"
						>
							{seasonName}
						</button>
					</div>
				) : (
					<p className="rc-standing__label">{shown}</p>
				)}
				{row ? (
					<>
						<p className="rc-standing__place">
							{ordinal(row.place)}
							<small>place</small>
						</p>
						<TierTag tierId={row.tierId} />
						<dl>
							<div>
								<dt>Points</dt>
								<dd>{formatNumber(row.points)}</dd>
							</div>
							<div>
								<dt>Ranked boards</dt>
								<dd>{row.runs}</dd>
							</div>
						</dl>
					</>
				) : null}
			</div>
		</Board>
	);
}
