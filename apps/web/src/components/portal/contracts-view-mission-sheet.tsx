"use client";

// The sheet for the picked mission: photo, objective, progress, rating,
// robots, class clears and pay.

import type { PortalSnapshot } from "@renown/game-data";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { useWayIn } from "../board-gate";
import { mapHeroImage, playerFacing, rewardLine } from "../playlist-data";
import { ratingKey, useCrowdRatings } from "../use-mission-ratings";
import { RewardChips } from "./contract-pay";
import { contractPrizes } from "./contract-prizes";
import { MissionClassClears } from "./contracts-view-class-clears";
import {
	clearObjective,
	difficultyLabel,
	type MissionRow,
	missionContractOf,
	waveCount,
} from "./contracts-view-model";
import { MissionRobots } from "./contracts-view-robots";
import { RatingStars } from "./rating-stars";
import { formatNumber, Meter } from "./shared";

export function MissionSheet({
	authenticated,
	row,
	snapshot,
}: {
	authenticated: boolean;
	row: MissionRow;
	snapshot: PortalSnapshot;
}) {
	const mission = row.entry;
	const contract = missionContractOf(snapshot.missionContracts, mission.id);
	const prizes = contract ? contractPrizes(contract) : [];
	const ratings = useCrowdRatings("missions");
	// The map's profile is a Records page: a link only while the map has a
	// run (board-gate.tsx).
	const profile = `/records/map/${encodeURIComponent(mission.mapId)}` as Route;
	const profileOpen = useWayIn(profile);
	return (
		<article className="rn-paper ct-sheet" key={mission.id}>
			<div className="ct-sheet__photo">
				<Image
					alt=""
					fill
					sizes="(max-width: 1100px) 100vw, 55vw"
					src={mapHeroImage(mission.mapId)}
				/>
				{profileOpen ? (
					<Link
						className="ct-sheet__site"
						href={profile}
						title={`${row.mapLabel} profile`}
					>
						{row.mapLabel}
					</Link>
				) : (
					<span className="ct-sheet__site">{row.mapLabel}</span>
				)}
			</div>
			<p className="ct-sheet__label">
				{difficultyLabel(mission.difficulty)} · {waveCount(mission.waves)}
			</p>
			<h2>{mission.name}</h2>
			<dl className="ct-sheet__facts">
				<div>
					<dt>Objective</dt>
					<dd>
						{/* A plain clear says what to do, not the mission's name again. */}
						{contract && contract.statKey !== "missionsCompleted" ? (
							<>
								{contract.title}
								<small>{playerFacing(contract.description)}</small>
							</>
						) : (
							clearObjective(mission.waves)
						)}
					</dd>
				</div>
				<div>
					<dt>Progress</dt>
					<dd>
						{authenticated
							? `${formatNumber(Math.min(row.progress, row.goal))} of ${formatNumber(row.goal)}`
							: "Sign in to see your progress"}
						{authenticated ? (
							<Meter max={row.goal} value={row.progress} />
						) : null}
					</dd>
				</div>
				<div>
					<dt>Mercs rate it</dt>
					<dd>
						<RatingStars
							empty="Too few ratings yet"
							rating={ratings?.get(ratingKey(mission.popfile))}
							spread
						/>
					</dd>
				</div>
				<MissionClassClears
					authenticated={authenticated}
					popfile={mission.popfile}
					waves={mission.waves}
				/>
			</dl>
			<MissionRobots
				authenticated={authenticated}
				missionId={mission.id}
				snapshot={snapshot}
			/>
			<div className="ct-sheet__pay">
				<div className="ct-sheet__prize">
					<span className="ct-sheet__paylabel">Pay</span>
					{prizes.length > 0 ? (
						<RewardChips prizes={prizes} />
					) : (
						<b>{contract ? rewardLine(contract) : "Mission reward"}</b>
					)}
				</div>
			</div>
			{row.done ? <span className="rn-stamp ct-sheet__stamp">Paid</span> : null}
		</article>
	);
}
