"use client";

// The run report: shown in the in-game browser when a run ends.

import type {
	PlayerStats,
	PortalSnapshot,
	RunSession,
} from "@renown/game-data";
import {
	findMapById,
	MVM_MISSIONS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";
import Image from "next/image";
import { useBoardShown, useWayIn } from "../board-gate";
import { mapHeroImage, playerFacing } from "../playlist-data";
import { ShareBar } from "../share-bar";
import { timerMissionId } from "../timer-view";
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
		"completed" | "durationSeconds" | "mode" | "stars" | "wave"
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
	if (run.completed) {
		return `${where}: cleared in ${time}, ${run.stars} of 5 stars. Think your squad is faster? Co-op MvM on Renown.`;
	}
	return run.wave > 0
		? `${where}: the robots held at wave ${run.wave} after ${time}. Rematch? Co-op MvM on Renown.`
		: `${where}: the robots held after ${time}. Rematch? Co-op MvM on Renown.`;
}

/** The mission's name as players know it. For a route that is not in the
 *  game data, the map's name, never a file name. */
export function runMissionLabel(
	run: Pick<RunSession, "mission">,
	mapLabel: string | null
): string {
	const known = [...MVM_MISSIONS, ...WORKSHOP_MISSIONS].find(
		(entry) =>
			entry.id === run.mission ||
			entry.popfile === run.mission ||
			timerMissionId(entry.popfile) === run.mission
	);
	if (known) {
		return known.name;
	}
	return /^mvm_/i.test(run.mission) && mapLabel
		? mapLabel
		: playerFacing(run.mission);
}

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
	const sharePath = useRunSharePath(run);
	// A board of one run (board-gate.tsx): no run, no report at all.
	const shown = useBoardShown("runs", run ? [run] : []);
	if (!(run && shown)) {
		return null;
	}
	const stats = statsOverride ?? snapshot.defaultStats;
	const mapName = findMapById(run.mapId)?.label ?? null;
	const mapLabel = mapName ?? run.mapId;
	const missionLabel = runMissionLabel(run, mapName);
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
			<h2>{missionLabel}</h2>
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
			{/* Your TF2 MvM scoreboard of this run; none on older runs. */}
			<RunScoreboardPanel scoreboard={run.scoreboard} />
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
