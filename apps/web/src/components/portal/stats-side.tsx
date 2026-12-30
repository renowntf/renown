"use client";

// The side of Stats > Leaderboards: Right now (mercs in the field, servers
// up), Daily honours (honors.tsx), Completionists (stats-completionists.tsx)
// and the latest runs. Each is a board (board-gate.tsx), left out whole while it has no rows; with none,
// the side itself is left out.

import {
	type AotSide,
	aotMissionSide,
	findMapById,
	isLiveServer,
	type PortalSnapshot,
} from "@renown/game-data";

import { Board, useBoardsShown } from "../board-gate";
import { playerFacing } from "../playlist-data";
import { useCompletionists } from "../use-completionists";
import { useHonors } from "../use-honors";
import { AotTags } from "./aot-tags";
import { HonorsBoard } from "./honors";
import { MapLink } from "./map-link";
import { runMissionLabel } from "./run-mission-label";
import { formatDuration, formatNumber, Rule, Stars } from "./shared";
import { CompletionistsBoard } from "./stats-completionists";

/** The servers up now: the rows of Right now. */
export function liveServers(
	snapshot: Pick<PortalSnapshot, "activity">
): PortalSnapshot["activity"] {
	return snapshot.activity.filter(isLiveServer);
}

function RightNow({ snapshot }: { snapshot: PortalSnapshot }) {
	const servers = liveServers(snapshot);
	const mercs = snapshot.activity.reduce(
		(count, server) => count + Math.max(0, server.players),
		0
	);
	return (
		<section aria-label="Right now" className="sv-live">
			<Rule>Right now</Rule>
			<dl className="rn-panel sv-now" data-testid="public-info-panel">
				<div>
					<dt>Mercs in the field</dt>
					<dd>{formatNumber(mercs)}</dd>
				</div>
				<div>
					<dt>Servers up</dt>
					<dd>{servers.length}</dd>
				</div>
				<div>
					<dt>Missions this week</dt>
					<dd>{snapshot.weeklyMissions.length}</dd>
				</div>
			</dl>
		</section>
	);
}

/** "Machine Massacre · Badlands": the mission, then its map, then the AOT
 *  tags of an Attack on Teufort mission. A mission the site knows only by
 *  its map shows the map once. */
function RunWhere({
	aotSide,
	mapId,
	mission,
}: {
	aotSide: AotSide | null;
	mapId: string;
	mission: string;
}) {
	const mapLabel = findMapById(mapId)?.label;
	const missionLabel = runMissionLabel({ mission }, mapLabel);
	const map = <MapLink fallback={playerFacing(mapId)} mapId={mapId} />;
	return (
		<>
			{missionLabel === mapLabel ? (
				map
			) : (
				<>
					{missionLabel} · {map}
				</>
			)}
			{aotSide ? " " : null}
			<AotTags side={aotSide} size="sm" />
		</>
	);
}

function LatestRuns({ snapshot }: { snapshot: PortalSnapshot }) {
	return (
		<section
			aria-label="Latest runs"
			className="sv-latest"
			data-testid="recent-matches-panel"
		>
			<Rule>Latest runs</Rule>
			<ul className="rn-rows">
				{snapshot.recentRuns.slice(0, 8).map((run) => (
					<li className="rn-row sv-run" key={run.id}>
						<span className={`rn-tag ${run.completed ? "rn-tag--red" : ""}`}>
							{run.completed ? "Clear" : "Run"}
						</span>
						<span className="rn-row__name">
							{run.displayName}
							<small>
								<RunWhere
									aotSide={aotMissionSide(run)}
									mapId={run.mapId}
									mission={run.mission}
								/>
							</small>
						</span>
						<span className="rn-row__value">
							<Stars stars={run.stars} />
							<small>
								Wave {run.wave}
								{run.durationSeconds > 0
									? ` · ${formatDuration(run.durationSeconds)}`
									: null}
							</small>
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}

/** Right now, Daily honours, Completionists and the latest runs, each while it has rows. */
export function StatsSide({ snapshot }: { snapshot: PortalSnapshot }) {
	const shown = useBoardsShown();
	const completionists = useCompletionists().data;
	const honors = useHonors();
	if (
		!(
			shown("servers", liveServers(snapshot)) ||
			shown("runs", honors?.holders ?? []) ||
			shown("runs", completionists?.rows ?? []) ||
			shown("runs", snapshot.recentRuns)
		)
	) {
		return null;
	}
	return (
		<div className="sv-side">
			<Board kind="servers" rows={liveServers(snapshot)}>
				<RightNow snapshot={snapshot} />
			</Board>
			{honors ? <HonorsBoard honors={honors} /> : null}
			{completionists ? <CompletionistsBoard board={completionists} /> : null}
			<Board kind="runs" rows={snapshot.recentRuns}>
				<LatestRuns snapshot={snapshot} />
			</Board>
		</div>
	);
}
