"use client";

// The service record's parts: season level and badge, and the tally. A guest
// sees the steps to start one instead (or to enlist while the servers are
// closed). The lobby's record (lobby/lobby-record.tsx) is made of them. The
// season pass level lives in the Pass tab's own header (season-pass-head),
// not in a card of its own (#230).

import type { PortalSnapshot, ProgressionSnapshot } from "@renown/game-data";
import { SERVERS_CLOSED, seasonLabelParts } from "@renown/game-data";

import { Badge3D } from "../badge-3d/badge-3d";
import SteamSignInButton from "../steam-sign-in-button";
import { seasonXpLine, seasonXpText } from "./service-record-xp";
import { formatNumber, Meter } from "./shared";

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

/** The season level: its badge, rank name and the XP bar to the next. */
export function RecordRank({ progress }: { progress: ProgressionSnapshot }) {
	const line = seasonXpLine(progress);
	return (
		<div className="pl-rank">
			<Badge3D className="pl-rank__badge" level={progress.seasonLevel} />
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
