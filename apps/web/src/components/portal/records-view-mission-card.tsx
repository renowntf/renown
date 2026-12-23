"use client";

// One mission card on the records hub: the map photo, then a line of times
// for every track of the mission that has one (records-view-missions.tsx
// hands it only those). A cell with no time stays blank, its label too, and
// a column that no track fills has no heading.

import type { TimerMissionSummary } from "@renown/game-data";
import { findMapById, formatTimeDelta } from "@renown/game-data";
import Image from "next/image";

import { mapHeroImage } from "../playlist-data";
import { boardHref, ordinal, recordsHref } from "../timer-view";
import { RecordsLink, RunTime, TrackChip } from "./records-parts";
import { holderLine, type MissionGroup } from "./records-view-helpers";
import { Breakable, formatNumber } from "./shared";

import "../../styles/records.css";

export function MissionCard({
	group,
	lead = false,
	seasonName,
}: {
	group: MissionGroup;
	/** The first card: its photo is the hub's largest paint, so it is asked
	 *  for at once and first, not lazily. */
	lead?: boolean;
	/** The current season in words (periodLabel). */
	seasonName: string;
}) {
	const first = group.tracks[0];
	if (!first) {
		return null;
	}
	const href = boardHref(group.missionId, first.track);
	const map = findMapById(group.mapId)?.label ?? group.mapId;
	const finishers = group.tracks.reduce(
		(most, track) => Math.max(most, track.finishers),
		0
	);
	const season = group.tracks.some((track) => track.seasonRecord);
	const yours = group.tracks.some((track) => track.you);
	return (
		<article className="rn-paper rc-card" data-tracks={group.tracks.length}>
			<RecordsLink className="rc-card__photo" href={href}>
				<Image
					alt=""
					fetchPriority={lead ? "high" : undefined}
					fill
					loading={lead ? "eager" : undefined}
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
					<span>{season ? seasonName : null}</span>
					<span>{yours ? "Your best" : null}</span>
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
						{formatNumber(finishers)} merc{finishers === 1 ? "" : "s"} on the
						boards
					</span>
					<RecordsLink
						action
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
	/** The current season in words (periodLabel). */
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
							{mission.seasonRecord ? (
								<>
									<b className="rc-line__label">{seasonName}</b>
									<RunTime ms={mission.seasonRecord.timeMs} />
									<small>
										{mission.seasonRecord.runId === record.runId
											? "Same run as the WR"
											: holderLine(mission.seasonRecord)}
									</small>
								</>
							) : null}
						</span>
						<span className="rc-line__cell is-pb">
							{mission.you ? (
								<>
									<b className="rc-line__label">Your best</b>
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
							) : null}
						</span>
					</>
				) : null}
				<span aria-hidden="true" className="rc-line__go">
					›
				</span>
			</RecordsLink>
		</li>
	);
}
