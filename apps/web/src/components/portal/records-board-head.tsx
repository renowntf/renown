"use client";

// The top of a board: the crumbs back to the records, the mission's map
// photo with its name, waves and track, the other tracks of the mission,
// and the share line.

import {
	findMapById,
	pickerShown,
	TIMER_ALL_TIME,
	TIMER_TRACK_LABELS,
	type TimerMissionSummary,
} from "@renown/game-data";
import Image from "next/image";

import { mapHeroImage } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { recordsHref } from "../timer-view";
import type { BoardRoute } from "./records-board-route";
import { RecordsLink, RecordsTab, TrackChip } from "./records-parts";
import { Breakable } from "./shared";

export function BoardHead({
	route,
	summaries,
	summary,
	title,
}: {
	route: BoardRoute;
	/** Every track of the mission with a time. */
	summaries: readonly TimerMissionSummary[];
	/** This board's track, when the index has it. */
	summary: TimerMissionSummary | null;
	title: string;
}) {
	const mapId = summary?.mapId ?? "";
	const map = findMapById(mapId)?.label ?? mapId;
	return (
		<>
			<nav aria-label="Records" className="rc-crumbs">
				<RecordsLink
					href={recordsHref({
						kind: "hub",
						period: TIMER_ALL_TIME,
						track: null,
						view: "missions",
					})}
				>
					Records
				</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{title}</span>
			</nav>

			<header className="rc-head">
				<div className="rc-head__photo">
					<Image
						alt=""
						fill
						priority
						sizes="(max-width: 760px) 100vw, 1500px"
						src={mapHeroImage(mapId || undefined)}
					/>
				</div>
				<div className="rc-head__text">
					<p className="rn-eyebrow">
						{map ? (
							<>
								<RecordsLink
									className="rc-head__map"
									href={recordsHref({ kind: "map", mapId })}
								>
									{map}
								</RecordsLink>
								{" · "}
							</>
						) : null}
						{summary
							? `${summary.waves} wave${summary.waves === 1 ? "" : "s"}`
							: "Timed mission"}
					</p>
					<h2>
						<Breakable text={title} />
					</h2>
					<TrackChip track={route.track} />
				</div>
				{/* The tracks with a time; one alone needs no choosing. */}
				{pickerShown(summaries) ? (
					<div
						aria-label="Tracks"
						className="rn-picks rc-head__tracks"
						role="tablist"
					>
						{summaries.map((mission) => (
							<RecordsTab
								href={recordsHref({
									...route,
									page: 1,
									track: mission.track,
								})}
								key={mission.track}
								label={TIMER_TRACK_LABELS[mission.track]}
								on={mission.track === route.track}
							/>
						))}
					</div>
				) : null}
			</header>
			<ShareBar
				className="rc-share"
				text={`Can your squad beat the ${title} record? Fastest Mann vs. Machine clears on Renown`}
				title={`${title} records`}
			/>
		</>
	);
}
