"use client";

// The service record: season level and badge, the tally, prestige and the
// season pass. A guest sees the steps to start one instead (or to enlist
// while the servers are closed). Its parts stand on their own too: the
// lobby's record (lobby/lobby-record.tsx) is made of the same ones.

import type { PortalSnapshot, ProgressionSnapshot } from "@renown/game-data";
import {
	getSeasonLevelBadge,
	SERVERS_CLOSED,
	seasonLabelParts,
} from "@renown/game-data";
import Image from "next/image";

import SteamSignInButton from "../steam-sign-in-button";
import { TAB_ROUTES } from "./portal-routes";
import { MyPrestige } from "./prestige-strip";
import { seasonXpLine, seasonXpText } from "./service-record-xp";
import { formatNumber, localBadgeAsset, Meter, passRewardName } from "./shared";
import { goTo } from "./store-nav";

/** The steps a guest takes to start a record, and the Steam button. */
export function RecordGuest({
	closed,
	snapshot,
}: {
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	snapshot: PortalSnapshot;
}) {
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

/**
 * XP the website granted (daily duty, goals, cake) that no game server has
 * paid yet, beside the XP bar and never in it: it says plainly that a game
 * on a Renown server pays it. Nothing shows while none is waiting.
 */
function RecordWaiting({ xp }: { xp: number }) {
	if (!(xp > 0)) {
		return null;
	}
	return (
		<p className="pl-rank__waiting">
			<b>{`+${formatNumber(xp)} XP banked`}</b>
			<span>
				Earned on the site. Play a game on any Renown server and it lands on
				your season level
			</span>
		</p>
	);
}

/**
 * The season level: its badge, rank name, the XP bar to the next and any
 * XP waiting to be paid into it.
 */
export function RecordRank({ progress }: { progress: ProgressionSnapshot }) {
	const badge = getSeasonLevelBadge(progress.seasonLevel);
	const line = seasonXpLine(progress);
	return (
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
					max={line.span}
					value={line.into}
					valueText={seasonXpText(line, formatNumber)}
				/>
				<p className="pl-rank__xp">
					<span>{formatNumber(progress.seasonXp)} XP</span>
					<span>
						{line.maxed
							? "Top level"
							: `${formatNumber(line.toNext)} XP to level ${line.nextLevel}`}
					</span>
				</p>
				<RecordWaiting xp={progress.pendingXp} />
			</div>
		</div>
	);
}

/** Missions cleared, best wave and career level. */
export function RecordTally({ progress }: { progress: ProgressionSnapshot }) {
	return (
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
	);
}

function openPassTab() {
	goTo(TAB_ROUTES.pass);
}

export function ServiceRecord({
	authenticated,
	closed,
	snapshot,
}: {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	snapshot: PortalSnapshot;
}) {
	if (!authenticated) {
		return <RecordGuest closed={closed} snapshot={snapshot} />;
	}
	const progress = snapshot.progression;
	const nextReward = snapshot.seasonPassRewards.find(
		(reward) => reward.level === progress.seasonPassLevel + 1
	);
	return (
		<div className="rn-panel pl-record">
			<RecordRank progress={progress} />
			<RecordTally progress={progress} />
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
					onClick={openPassTab}
					type="button"
				>
					Open pass
				</button>
			</div>
		</div>
	);
}
