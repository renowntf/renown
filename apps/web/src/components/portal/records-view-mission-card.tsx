"use client";

// One mission card on the records hub: the map photo, then a line of times
// for every timed track of the mission.

import type { TimerMissionSummary } from "@renown/game-data";
import { findMapById, formatTimeDelta } from "@renown/game-data";
import Image from "next/image";

import { mapHeroImage } from "../playlist-data";
import { boardHref, ordinal, recordsHref } from "../timer-view";
import { RecordsLink, RunTime, TrackChip } from "./records-parts";
import { holderLine, type MissionGroup } from "./records-view-helpers";
import { Breakable, formatNumber } from "./shared";

export function MissionCard({
	group,
	seasonName,
}: {
	group: MissionGroup;
	/** The current season in words (periodLabel). */
	seasonName: string;
}) {
	const first = group.tracks[0];
	const href = boardHref(group.missionId, first.track);
	const map = findMapById(group.mapId)?.label ?? group.mapId;
	const finishers = group.tracks.reduce(
		(most, track) => Math.max(most, track.finishers),
		0
	);
	return (
		<article className="rn-paper rc-card" data-tracks={group.tracks.length}>
			<RecordsLink className="rc-card__photo" href={href}>
				<Image
					alt=""
					fill
					sizes="(max-width: 760px) 90vw, 260px"
					src={mapHeroImage(group.mapId)}
				/>
				<span className="rc-card__plate">
					<span className="rc-card__map">{map}</span>
					<span className="rc-card__title">
						<Breakable text={group.title} />
					</span>
				</span>
			</RecordsLink>
			<div className="rc-card__body">
				<h3 className="rc-sr">{group.title}</h3>
				<div aria-hidden="true" className="rc-card__head">
					<span>Track</span>
					<span>World record</span>
					<span>{seasonName}</span>
					<span>Your best</span>
				</div>
				<ul className="rc-card__tracks">
					{group.tracks.map((mission) => (
						<TrackLine
							key={mission.track}
							mission={mission}
							seasonName={seasonName}
						/>
					))}
				</ul>
				<p className="rc-card__foot">
					<span>
						{finishers > 0
							? `${formatNumber(finishers)} merc${finishers === 1 ? "" : "s"} on the boards`
							: "Nobody has finished yet"}
					</span>
					<RecordsLink
						className="rc-card__maplink"
						href={recordsHref({ kind: "map", mapId: group.mapId })}
					>
						<span aria-hidden="true" className="rc-card__mappin" />
						{map} map
					</RecordsLink>
				</p>
			</div>
		</article>
	);
}

/** One track of a mission: its record, season record and your best. */
function TrackLine({
	mission,
	seasonName,
}: {
	mission: TimerMissionSummary;
	seasonName: string;
}) {
	const href = boardHref(mission.missionId, mission.track);
	const record = mission.record;
	const gap = record && mission.you ? mission.you.timeMs - record.timeMs : null;
	return (
		<li
			data-track={mission.track}
			data-wr={mission.you?.place === 1 ? "you" : undefined}
		>
			<RecordsLink className="rc-line" href={href}>
				<span className="rc-line__track">
					<TrackChip track={mission.track} />
					<small>
						{mission.waves} wave{mission.waves === 1 ? "" : "s"}
					</small>
				</span>
				{record ? (
					<>
						<span className="rc-line__cell is-wr">
							<b className="rc-line__label">World record</b>
							<RunTime ms={record.timeMs} />
							<small>{holderLine(record)}</small>
						</span>
						<span className="rc-line__cell">
							<b className="rc-line__label">{seasonName}</b>
							{mission.seasonRecord ? (
								<>
									<RunTime ms={mission.seasonRecord.timeMs} />
									<small>
										{mission.seasonRecord.runId === record.runId
											? "Same run as the WR"
											: holderLine(mission.seasonRecord)}
									</small>
								</>
							) : (
								<small>Open this season</small>
							)}
						</span>
						<span className="rc-line__cell is-pb">
							<b className="rc-line__label">Your best</b>
							{mission.you ? (
								<>
									<RunTime ms={mission.you.timeMs} />
									<small>
										{mission.you.place === 1 ? (
											"You hold the record"
										) : (
											<>
												<span className="rc-delta" data-sign="behind">
													{formatTimeDelta(gap ?? 0)}
												</span>{" "}
												· {ordinal(mission.you.place)} of{" "}
												{formatNumber(mission.finishers)}
											</>
										)}
									</small>
								</>
							) : (
								<small>No time yet</small>
							)}
						</span>
					</>
				) : (
					<span className="rc-line__empty">No time yet</span>
				)}
				<span aria-hidden="true" className="rc-line__go">
					›
				</span>
			</RecordsLink>
		</li>
	);
}
