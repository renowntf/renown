"use client";

// The run report: shown in the in-game browser when a run ends.

import type {
	CanteenUse,
	MatchSquadMerc,
	PlayerStats,
	PortalSnapshot,
	RunSession,
} from "@renown/game-data";
import {
	afkTimeText,
	aotMissionSide,
	findMapById,
	MVM_MISSIONS,
	runAfkText,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import Image from "next/image";
import { useWayIn } from "../board-gate";
import { mapHeroImage } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { timerMissionId } from "../timer-view";
import { AotTags } from "./aot-tags";
import { CanteenPanel } from "./canteens";
import { runMissionLabel } from "./run-mission-label";
import { RunScoreboardPanel } from "./run-scoreboard";
import { formatDuration, formatNumber, Stars } from "./shared";

/**
 * Where a finished run can be shown off. The report itself sits at a
 * signed-in address, and its run number is not a timed-run id, so a share
 * points at the mission's public records board, or at the map's profile when
 * the run has no board (an Expedition, an unknown mission). Null when
 * neither is known.
 */
export function runSharePath(
	run: Pick<RunSession, "mapId" | "mission" | "mode">
): string | null {
	const mission =
		run.mode === "rift"
			? [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].find(
					(entry) =>
						entry.id === run.mission ||
						entry.popfile === run.mission ||
						timerMissionId(entry.popfile) === run.mission
				)
			: undefined;
	if (mission) {
		return `/records/${encodeURIComponent(timerMissionId(mission.popfile))}`;
	}
	if (findMapById(run.mapId)) {
		return `/records/map/${encodeURIComponent(run.mapId)}`;
	}
	return null;
}

/** Where a run's share points, while that board or map has rows
 *  (board-gate.tsx); null with none, so no share leads to an empty page. */
export function useRunSharePath(
	run: Pick<RunSession, "mapId" | "mission" | "mode"> | undefined
): string | null {
	const path = run ? runSharePath(run) : null;
	return useWayIn(path) ? path : null;
}

/** The post for a finished run, from what its report shows. The map is left
 *  out when it is not known, so no raw id reaches the post. */
export function runShareText(
	run: Pick<
		RunSession,
		| "completed"
		| "durationSeconds"
		| "mode"
		| "squadCompleted"
		| "stars"
		| "wave"
	>,
	missionLabel: string,
	mapLabel: string | null
): string {
	const where =
		mapLabel && missionLabel !== mapLabel
			? `${missionLabel} on ${mapLabel}`
			: missionLabel;
	const time = formatDuration(run.durationSeconds);
	// An Expedition has no win, only how far the squad got.
	if (run.mode === "expedition") {
		return run.wave > 0
			? `${where}: wave ${run.wave} reached in ${time}, ${run.stars} of 5 stars. How deep can your squad go? Co-op MvM on Renown.`
			: `${where}: an Expedition of ${time}. How deep can your squad go? Co-op MvM on Renown.`;
	}
	if (run.completed || run.squadCompleted) {
		return `${where}: cleared in ${time}, ${run.stars} of 5 stars. Think your squad is faster? Co-op MvM on Renown.`;
	}
	return run.wave > 0
		? `${where}: the robots held at wave ${run.wave} after ${time}. Rematch? Co-op MvM on Renown.`
		: `${where}: the robots held after ${time}. Rematch? Co-op MvM on Renown.`;
}

export function MatchResultPanel({
	bots,
	runOverride,
	snapshot,
	squad,
	statsOverride,
}: {
	/** The bots' canteens of the run. */
	bots?: CanteenUse;
	runOverride?: PortalSnapshot["recentRuns"][number];
	snapshot: Pick<PortalSnapshot, "defaultStats" | "recentRuns">;
	/** Everyone who played the run, for their canteens. */
	squad?: readonly MatchSquadMerc[];
	statsOverride?: PlayerStats;
}) {
	const run =
		runOverride ??
		snapshot.recentRuns.find((entry) => entry.completed) ??
		snapshot.recentRuns[0];
	const sharePath = useRunSharePath(run);
	// The merc's own run, already here: it waits for no board to open.
	if (!run) {
		return null;
	}
	const stats = statsOverride ?? snapshot.defaultStats;
	const mapName = findMapById(run.mapId)?.label ?? null;
	const mapLabel = mapName ?? run.mapId;
	const missionLabel = runMissionLabel(run, mapName);
	const cleared = run.completed || run.squadCompleted === true;
	const credits = run.scoreboard?.creditsCollected;
	const firstWave = run.waveStarsFrom ?? 1;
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
					{cleared ? "Cleared" : "Run over"}
				</span>
			</div>
			<p className="mr__label">
				{run.mode === "expedition" ? "Expedition" : "Mission"}
			</p>
			<h2>{missionLabel}</h2>
			<AotTags className="mr__aot" side={aotMissionSide(run)} />
			<div className="mr__stars">
				<Stars stars={run.stars} />
				<b>{run.stars} of 5 stars</b>
			</div>
			{cleared && !run.completed ? (
				<p className="mr__afk">
					Your squad cleared it. You did not play every wave, so it is not a
					clear for you.
				</p>
			) : null}
			{run.afk ? <p className="mr__afk">{runAfkText(run.afk, "you")}</p> : null}
			<dl className="mr__numbers">
				{run.durationSeconds > 0 ? (
					<div>
						<dt>Time</dt>
						<dd>{formatDuration(run.durationSeconds)}</dd>
					</div>
				) : null}
				<div>
					<dt>Wave</dt>
					<dd>{run.wave}</dd>
				</div>
				{/* This run's credits; a run without a scoreboard has no count. */}
				{credits === undefined ? null : (
					<div className="is-gold">
						<dt>Credits to XP</dt>
						<dd>{formatNumber(credits)}</dd>
					</div>
				)}
			</dl>
			{run.waveStars.length > 0 ? (
				<ol aria-label="Stars per wave" className="mr__waves">
					{run.waveStars.map((waveStar, index) => {
						const wave = firstWave + index;
						const away = run.afk?.waves.find((entry) => entry.wave === wave);
						return (
							<li key={`wave-${wave}`}>
								<b>
									Wave {wave}
									{away ? <small>AFK {afkTimeText(away)}</small> : null}
								</b>
								<Stars stars={waveStar} />
							</li>
						);
					})}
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
			{/* Your TF2 MvM scoreboard of this run; none on older runs. */}
			<RunScoreboardPanel scoreboard={run.scoreboard} />
			<CanteenPanel bots={bots} run={run} squad={squad} />
			{sharePath ? (
				<ShareBar
					className="sh-spot--report"
					compact
					path={sharePath}
					text={runShareText(run, missionLabel, mapName)}
					title={`${missionLabel} on Renown`}
				/>
			) : null}
		</section>
	);
}
