"use client";

// A map's missions on its profile, as a ledger: each with its difficulty
// pips, waves, crowd rating, world record and your best, and the boards it
// has. A row opens the mission's board.

import type { TimerMissionSummary } from "@renown/game-data";

import { difficultyLevel } from "../board-view";
import { DIFFICULTY_LABELS } from "../playlist-data";
import { boardHref, timerMissionId } from "../timer-view";
import { ratingKey, useCrowdRatings } from "../use-mission-ratings";
import { RatingStars } from "./rating-stars";
import type { ProfileMission } from "./records-map-data";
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
	return (
		<section aria-labelledby="mp-missions" className="mp-section">
			<h3 className="mp-title" id="mp-missions">
				Missions
				{threat ? <small>{threat}</small> : null}
			</h3>
			<div className="mp-sheet">
				<p aria-hidden="true" className="mp-sheet__head">
					<span>No.</span>
					<span>Mission</span>
					<span>World record</span>
					<span>Your best</span>
					<span>Boards</span>
				</p>
				<ol className="mp-ledger">
					{missions.map((mission, index) => {
						const boards = boardsOf(mission.popfile);
						const full = boards.find((entry) => entry.track === "mission");
						const best: TimerMissionSummary | undefined = full ?? boards[0];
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
									<span
										className="mp-row__time"
										data-col="record"
										data-set={Boolean(record)}
									>
										<small>World record</small>
										{record ? <RunTime ms={record.timeMs} /> : <em>Open</em>}
									</span>
									<span className="mp-row__time" data-set={Boolean(best?.you)}>
										<small>Your best</small>
										{best?.you ? (
											<RunTime ms={best.you.timeMs} />
										) : (
											<em>No time</em>
										)}
									</span>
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
