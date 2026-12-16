"use client";

// The Missions view of the records hub: every mission board with a time,
// with the latest records and the top mercs beside it. Each is a board
// (board-gate.tsx): a mission with no time is left off, the track picker
// lists only tracks with times (and gives way with one), and the side
// boards are left out while they have no rows.

import type { TimerIndex, TimerRanking, TimerTrack } from "@renown/game-data";
import {
	findMapById,
	pickerShown,
	TIMER_TRACK_LABELS,
	TIMER_TRACKS,
	timedSummaries,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";

import { Board, useBoardsShown } from "../board-gate";

import { periodLabel, type RecordsRoute, recordsHref } from "../timer-view";
import { RecordsLink, type RecordsShared, RecordsTab } from "./records-parts";
import { groupMissions, onePerRun } from "./records-view-helpers";
import { useRowLooks } from "./records-view-looks";
import { MissionCard } from "./records-view-mission-card";
import { RankingRow } from "./records-view-ranking";
import { RecentRows, useRecentFeed } from "./records-view-recent";
import { EmptyState, Rule } from "./shared";

/** The latest records and the top mercs, each while it has rows. */
function MissionsSide({
	mySteamId,
	route,
	shared,
	top,
}: {
	mySteamId: string | null;
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
	top: TimerRanking | null;
}) {
	const shown = useBoardsShown();
	const topLook = useRowLooks(top?.rows ?? []);
	const feed = onePerRun(useRecentFeed(20), 5);
	if (!(shown("timerFeed", feed) || shown("timer", top?.rows))) {
		return null;
	}
	return (
		<aside aria-label="Latest" className="rc-side">
			<Board kind="timerFeed" rows={feed}>
				<section aria-label="Latest records">
					<Rule>Latest records</Rule>
					<RecentRows
						compact
						entries={feed}
						mySteamId={mySteamId}
						now={shared.now}
					/>
					<RecordsLink
						action
						className="rn-btn rn-btn--sm pl-more"
						href={recordsHref({ ...route, view: "recent" })}
					>
						All recent records
					</RecordsLink>
				</section>
			</Board>
			<Board kind="timer" rows={top?.rows}>
				<section aria-label="Top mercs">
					<Rule note="All time">Top mercs</Rule>
					<ol className="rn-rows">
						{top?.rows.map((row) => (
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
					<RecordsLink
						action
						className="rn-btn rn-btn--sm pl-more"
						href={recordsHref({ ...route, view: "ranking" })}
					>
						Full ranking
					</RecordsLink>
				</section>
			</Board>
		</aside>
	);
}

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
	const [query, setQuery] = useBackState("missions:query", "");
	const search = query.trim().toLowerCase();
	const timed = timedSummaries(index);
	// Only the tracks with a time; a track asked for with none shows them all.
	const tracks = TIMER_TRACKS.filter((entry) =>
		timed.some((mission) => mission.track === entry)
	);
	const track =
		route.track && tracks.includes(route.track) ? route.track : null;
	const missions = timed
		.filter((mission) => !track || mission.track === track)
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
		...tracks.map((id) => ({ id, label: TIMER_TRACK_LABELS[id] })),
	];
	return (
		<div className="rc-cols">
			<Board kind="timer" rows={timed}>
				<section aria-label="Mission boards">
					<Rule note={`${timed.length} board${timed.length === 1 ? "" : "s"}`}>
						Missions
					</Rule>
					<div className="sv-bar">
						{/* Two tracks with times or more: one alone is "All tracks". */}
						{pickerShown(tracks) ? (
							<div aria-label="Tracks" className="rn-picks" role="tablist">
								{filters.map((filter) => (
									<RecordsTab
										href={recordsHref({ ...route, track: filter.id })}
										key={filter.id ?? "all"}
										label={filter.label}
										on={track === filter.id}
									/>
								))}
							</div>
						) : null}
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
							{groupMissions(missions).map((group, place) => (
								<MissionCard
									group={group}
									key={group.missionId}
									lead={place === 0}
									seasonName={periodLabel(shared.seasonId, shared.season)}
								/>
							))}
						</div>
					) : (
						<EmptyState title="No mission by that name" />
					)}
				</section>
			</Board>
			<MissionsSide
				mySteamId={mySteamId}
				route={route}
				shared={shared}
				top={top}
			/>
		</div>
	);
}
