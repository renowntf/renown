"use client";

// The Missions view of the records hub: every mission board, with the latest
// records and the top mercs beside it.

import type { TimerIndex, TimerRanking, TimerTrack } from "@renown/game-data";
import {
	findMapById,
	TIMER_TRACK_LABELS,
	TIMER_TRACKS,
} from "@renown/game-data";
import { useState } from "react";

import { periodLabel, type RecordsRoute, recordsHref } from "../timer-view";
import { RecordsLink, type RecordsShared, RecordsTab } from "./records-parts";
import { groupMissions } from "./records-view-helpers";
import { useRowLooks } from "./records-view-looks";
import { MissionCard } from "./records-view-mission-card";
import { RankingRow } from "./records-view-ranking";
import { RecentView } from "./records-view-recent";
import { EmptyState, Rule } from "./shared";

export function MissionsIndex({
	index,
	mySteamId,
	route,
	shared,
	top,
}: {
	index: TimerIndex;
	mySteamId: string | null;
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
	top: TimerRanking | null;
}) {
	const [query, setQuery] = useState("");
	const topLook = useRowLooks(top?.rows ?? []);
	const search = query.trim().toLowerCase();
	const missions = [...index.missions]
		.filter((mission) => !route.track || mission.track === route.track)
		.filter(
			(mission) =>
				!search ||
				mission.title.toLowerCase().includes(search) ||
				(findMapById(mission.mapId)?.label ?? mission.mapId)
					.toLowerCase()
					.includes(search)
		);
	const filters: readonly { id: TimerTrack | null; label: string }[] = [
		{ id: null, label: "All tracks" },
		...TIMER_TRACKS.map((track) => ({
			id: track,
			label: TIMER_TRACK_LABELS[track],
		})),
	];
	return (
		<div className="rc-cols">
			<section aria-label="Mission boards">
				<Rule note={`${index.missions.length} boards`}>Missions</Rule>
				<div className="sv-bar">
					<div aria-label="Tracks" className="rn-picks" role="tablist">
						{filters.map((filter) => (
							<RecordsTab
								href={recordsHref({ ...route, track: filter.id })}
								key={filter.id ?? "all"}
								label={filter.label}
								on={route.track === filter.id}
							/>
						))}
					</div>
					<input
						aria-label="Find a mission or map"
						autoComplete="off"
						className="rn-input"
						name="records-search"
						onChange={(event) => setQuery(event.target.value)}
						placeholder="Find a mission or map"
						type="search"
						value={query}
					/>
				</div>
				{missions.length > 0 ? (
					<div className="rc-cards">
						{groupMissions(missions).map((group) => (
							<MissionCard
								group={group}
								key={group.missionId}
								seasonName={periodLabel(shared.seasonId, shared.season)}
							/>
						))}
					</div>
				) : (
					<EmptyState
						title={
							index.missions.length === 0
								? "No timed missions yet"
								: "No mission by that name"
						}
					/>
				)}
			</section>

			<aside aria-label="Latest" className="rc-side">
				<section aria-label="Latest records">
					<Rule>Latest records</Rule>
					<RecentView
						compact
						limit={5}
						mySteamId={mySteamId}
						now={shared.now}
					/>
					<RecordsLink
						className="rn-btn rn-btn--sm pl-more"
						href={recordsHref({ ...route, view: "recent" })}
					>
						All recent records
					</RecordsLink>
				</section>
				<section aria-label="Top mercs">
					<Rule note="All time">Top mercs</Rule>
					{top && top.rows.length > 0 ? (
						<ol className="rn-rows">
							{top.rows.map((row) => (
								<li key={row.steamId}>
									<RankingRow
										compact
										look={topLook(row)}
										mySteamId={mySteamId}
										row={row}
									/>
								</li>
							))}
						</ol>
					) : (
						<EmptyState title="Nobody is ranked yet" />
					)}
					<RecordsLink
						className="rn-btn rn-btn--sm pl-more"
						href={recordsHref({ ...route, view: "ranking" })}
					>
						Full ranking
					</RecordsLink>
				</section>
			</aside>
		</div>
	);
}
