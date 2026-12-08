"use client";

// The service record on the mission board: season level and badge, the
// tally, prestige and the season pass. A guest sees the steps to start one
// instead (or to enlist while the servers are closed).

import type { PortalSnapshot } from "@renown/game-data";
import {
	getSeasonLevelBadge,
	SERVERS_CLOSED,
	seasonLabelParts,
} from "@renown/game-data";
import Image from "next/image";

import SteamSignInButton from "../steam-sign-in-button";
import { MyPrestige } from "./prestige-strip";
import { formatNumber, localBadgeAsset, Meter, passRewardName } from "./shared";

export function ServiceRecord({
	authenticated,
	closed,
	onOpenPass,
	snapshot,
}: {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	onOpenPass: () => void;
	snapshot: PortalSnapshot;
}) {
	if (!authenticated) {
		const steps = closed
			? ["Sign in with Steam", "Say where you play", SERVERS_CLOSED]
			: [
					"Sign in with Steam",
					"Pick a playlist, press Play",
					"TF2 opens and joins",
				];
		return (
			<div className="rn-panel pl-guest">
				<p className="rn-h2">
					{closed
						? `Enlist for ${seasonLabelParts(snapshot.season).season}`
						: "Start your record"}
				</p>
				<ol>
					{steps.map((step, index) => (
						<li key={step}>
							<b>{index + 1}</b>
							<span>{step}</span>
						</li>
					))}
				</ol>
				<SteamSignInButton
					label={closed ? "ENLIST WITH STEAM" : "SIGN IN WITH STEAM"}
				/>
			</div>
		);
	}
	const progress = snapshot.progression;
	const badge = getSeasonLevelBadge(progress.seasonLevel);
	const nextReward = snapshot.seasonPassRewards.find(
		(reward) => reward.level === progress.seasonPassLevel + 1
	);
	return (
		<div className="rn-panel pl-record">
			<div className="pl-rank">
				<Image
					alt=""
					height={132}
					src={localBadgeAsset(badge.imageUrl)}
					unoptimized
					width={132}
				/>
				<div>
					<p className="pl-rank__grade">Season level {progress.seasonLevel}</p>
					<p className="pl-rank__name">{progress.seasonGrade}</p>
					<Meter
						gold
						max={progress.seasonXpToNext - progress.seasonXpForLevel}
						value={progress.seasonXp - progress.seasonXpForLevel}
					/>
					<p className="pl-rank__xp">
						<span>{formatNumber(progress.seasonXp)} XP</span>
						<span>
							Next level at {formatNumber(progress.seasonXpToNext)} XP
						</span>
					</p>
				</div>
			</div>
			<dl className="pl-tally">
				<div>
					<dt>Missions cleared</dt>
					<dd>{formatNumber(progress.missionsCompleted)}</dd>
				</div>
				<div>
					<dt>Best wave</dt>
					<dd>{formatNumber(progress.bestWave)}</dd>
				</div>
				<div>
					<dt>Career level</dt>
					<dd>{formatNumber(progress.careerLevel)}</dd>
				</div>
			</dl>
			<MyPrestige authenticated={authenticated} season={snapshot.season} />
			<div className="pl-pass">
				<div>
					<b>
						Season pass · Level {progress.seasonPassLevel} of{" "}
						{progress.seasonPassMaxLevel}
					</b>
					<span>
						{nextReward
							? `Next reward at level ${nextReward.level}: ${passRewardName(nextReward.free)}`
							: "Every level is yours."}
					</span>
				</div>
				<button
					className="rn-btn rn-btn--sm"
					onClick={onOpenPass}
					type="button"
				>
					Open pass
				</button>
			</div>
		</div>
	);
}
