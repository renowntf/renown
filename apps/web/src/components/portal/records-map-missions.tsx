"use client";

// A map's missions on its profile, as a ledger: each with its difficulty
// pips, waves, crowd rating, world record and your best, and the boards it
// has. A row opens the mission's board while it holds a time (RecordsLink,
// board-gate.tsx); a mission with none is plain, its time cells blank. A
// time column that no mission fills is left out whole (records-map-ledger.ts).

import type { TimerMissionSummary } from "@renown/game-data";

import { difficultyLevel } from "../board-view";
import { DIFFICULTY_LABELS } from "../playlist-data";
import { boardHref, timerMissionId } from "../timer-view";
import { ratingKey, useCrowdRatings } from "../use-mission-ratings";
import { RatingStars } from "./rating-stars";
import type { ProfileMission } from "./records-map-data";
import { ledgerOf } from "./records-map-ledger";
import { RecordsLink, RunTime, TrackChip } from "./records-parts";

export function MapMissions({
	boardsOf,
	missions,
	threat,
}: {
	/** The record boards of one mission, by its popfile. */
	boardsOf: (popfile: string) => TimerMissionSummary[];
	missions: readonly ProfileMission[];
	threat: string | null | undefined;
}) {
	// What mercs said after their runs here (Bad, Good, Very good).
	const missionRatings = useCrowdRatings("missions");
	const { lines, manyBoards, times } = ledgerOf(missions, boardsOf);
	// A map the game data lists no mission for: no ledger over nothing.
	if (lines.length === 0) {
		return null;
	}
	return (
		<section aria-labelledby="mp-missions" className="mp-section">
			<h3 className="mp-title" id="mp-missions">
				Missions
				{threat ? <small>{threat}</small> : null}
			</h3>
			<div className="mp-sheet" data-times={times}>
				<p aria-hidden="true" className="mp-sheet__head">
					<span>No.</span>
					<span>Mission</span>
					{times === "none" ? null : <span>World record</span>}
					{times === "all" ? <span>Your best</span> : null}
					{/* The last column keeps its place; it is named while it holds a chip. */}
					<span>{manyBoards ? "Boards" : null}</span>
				</p>
				<ol className="mp-ledger">
					{lines.map(({ best, boards, mission }, index) => {
						const record = best?.record ?? null;
						const difficulty =
							DIFFICULTY_LABELS[mission.difficulty] ?? mission.difficulty;
						// An unknown difficulty still shows one pip.
						const pips = difficultyLevel(mission.difficulty) || 1;
						return (
							<li key={mission.id}>
								<RecordsLink
									className="mp-row"
									href={boardHref(
										timerMissionId(mission.popfile),
										best?.track ?? "mission"
									)}
								>
									<span aria-hidden="true" className="mp-row__no">
										{String(index + 1).padStart(2, "0")}
									</span>
									<span className="mp-row__name">
										<b>{mission.name}</b>
										<small>
											<span
												aria-hidden="true"
												className="mp-pips"
												data-level={pips}
											>
												{Array.from({ length: 5 }, (_, pip) => (
													// biome-ignore lint/suspicious/noArrayIndexKey: fixed pips
													<i data-on={pip < pips} key={pip} />
												))}
											</span>
											{difficulty} · {mission.waves}{" "}
											{mission.waves === 1 ? "wave" : "waves"}
										</small>
										<RatingStars
											rating={missionRatings?.get(ratingKey(mission.popfile))}
											size="sm"
										/>
									</span>
									{times === "none" ? null : (
										<span className="mp-row__time" data-col="record">
											{record ? (
												<>
													<small>World record</small>
													<RunTime ms={record.timeMs} />
												</>
											) : null}
										</span>
									)}
									{times === "all" ? (
										<span className="mp-row__time">
											{best?.you ? (
												<>
													<small>Your best</small>
													<RunTime ms={best.you.timeMs} />
												</>
											) : null}
										</span>
									) : null}
									<span className="mp-row__tracks">
										{boards.length > 1
											? boards.map((entry) => (
													<TrackChip key={entry.track} track={entry.track} />
												))
											: null}
									</span>
								</RecordsLink>
							</li>
						);
					})}
				</ol>
			</div>
		</section>
	);
}
