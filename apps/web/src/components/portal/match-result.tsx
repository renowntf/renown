"use client";

// The run report: shown in the in-game browser when a run ends.

import type { PlayerStats, PortalSnapshot } from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";

import { mapHeroImage, playerFacing } from "../playlist-data";
import { formatDuration, formatNumber, Stars } from "./shared";

export function MatchResultPanel({
	runOverride,
	snapshot,
	statsOverride,
}: {
	runOverride?: PortalSnapshot["recentRuns"][number];
	snapshot: Pick<PortalSnapshot, "defaultStats" | "recentRuns">;
	statsOverride?: PlayerStats;
}) {
	const run =
		runOverride ??
		snapshot.recentRuns.find((entry) => entry.completed) ??
		snapshot.recentRuns[0];
	if (!run) {
		return (
			<section
				aria-label="Run report"
				className="rn-empty"
				data-testid="match-result"
			>
				<strong>No runs on record yet</strong>
				<small>
					Finish a run to see its time, waves and stars on this report.
				</small>
			</section>
		);
	}
	const stats = statsOverride ?? snapshot.defaultStats;
	const mapLabel = findMapById(run.mapId)?.label ?? run.mapId;
	return (
		<section
			aria-label="Run report"
			className="rn-paper mr"
			data-testid="match-result"
		>
			<div className="mr__photo">
				<Image
					alt=""
					fill
					priority
					sizes="(max-width: 980px) 100vw, 900px"
					src={mapHeroImage(run.mapId)}
				/>
				<span className="mr__site">{mapLabel}</span>
				<span className="rn-stamp mr__stamp">
					{run.completed ? "Cleared" : "Run over"}
				</span>
			</div>
			<p className="mr__label">
				{run.mode === "rift" ? "Mission" : "Expedition"} · {run.serverLabel}
			</p>
			<h2>{playerFacing(run.mission)}</h2>
			<div className="mr__stars">
				<Stars stars={run.stars} />
				<b>{run.stars} of 5 stars</b>
			</div>
			<dl className="mr__numbers">
				<div>
					<dt>Time</dt>
					<dd>{formatDuration(run.durationSeconds)}</dd>
				</div>
				<div>
					<dt>Wave</dt>
					<dd>{run.wave}</dd>
				</div>
				<div className="is-gold">
					<dt>Credits to XP</dt>
					<dd>{formatNumber(stats.creditsCollected)}</dd>
				</div>
				<div>
					<dt>Ducks</dt>
					<dd>+{run.ducksEarned}</dd>
				</div>
			</dl>
			{run.waveStars.length > 0 ? (
				<ol aria-label="Stars per wave" className="mr__waves">
					{run.waveStars.map((waveStar, index) => (
						<li key={`wave-${index + 1}`}>
							<b>Wave {index + 1}</b>
							<Stars stars={waveStar} />
						</li>
					))}
				</ol>
			) : null}
			<dl className="mr__career">
				<div>
					<dt>Damage, career</dt>
					<dd>{formatNumber(stats.damage)}</dd>
				</div>
				<div>
					<dt>Kills, career</dt>
					<dd>{formatNumber(stats.kills)}</dd>
				</div>
				<div>
					<dt>Robots scrapped, career</dt>
					<dd>{formatNumber(stats.robotsKilled)}</dd>
				</div>
			</dl>
		</section>
	);
}
