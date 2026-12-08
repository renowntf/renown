"use client";

// Records: timed missions, kept the way surf and jump servers keep them.
// World records and season records for every mission, track and squad size,
// personal bests, a points ranking and a feed of new records. Every number
// comes from the API; an API from before timed records answers 404, and the
// screen then says so instead of showing made-up times.

import type { SeasonConfig, TimerRankingRow } from "@renown/game-data";
import type { ReactNode } from "react";

import {
	ordinal,
	parseRecordsLocation,
	parseTimerIndex,
	parseTimerRanking,
	type RecordsHubView,
	type RecordsRoute,
	recordsHref,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { RecordsBoard } from "./records-board";
import { RecordsGauntlet } from "./records-gauntlet";
import { RecordsMap } from "./records-map";
import { MapsWall } from "./records-maps";
import {
	RecordsLink,
	RecordsLoading,
	RecordsNav,
	type RecordsShared,
	RecordsTab,
	RecordsUnavailable,
	TierTag,
} from "./records-parts";
import { RecordsPlayer } from "./records-player";
import { RecordsRun } from "./records-run";
import { RecordsTotals } from "./records-totals";
import { MissionsIndex } from "./records-view-missions";
import { RankingView } from "./records-view-ranking";
import { RecentView } from "./records-view-recent";
import { formatNumber } from "./shared";

export function RecordsView({
	authenticated,
	location,
	mySteamId,
	now,
	onNavigate,
	season,
}: {
	authenticated: boolean;
	/** The records address on screen: path and query. */
	location: string;
	mySteamId: string | null;
	now: number;
	onNavigate: (href: string) => void;
	/** The running season, from the season config: names a period, and is the season until the API says. */
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const url = new URL(location, "https://renown.tf");
	const route = parseRecordsLocation(url.pathname, url.search);
	const index = useTimerAnswer("", parseTimerIndex);
	const shared: RecordsShared = {
		authenticated,
		index,
		mySteamId,
		now,
		season,
		seasonId: index.data?.seasonId || season.id,
	};
	let screen: ReactNode;
	switch (route.kind) {
		case "board":
			screen = <RecordsBoard route={route} shared={shared} />;
			break;
		case "run":
			screen = <RecordsRun runId={route.runId} shared={shared} />;
			break;
		case "player":
			screen = <RecordsPlayer shared={shared} steamId={route.steamId} />;
			break;
		case "map":
			screen = <RecordsMap mapId={route.mapId} shared={shared} />;
			break;
		default:
			screen = <RecordsHub route={route} shared={shared} />;
	}
	return (
		<RecordsNav.Provider value={onNavigate}>
			<div className="rn-view rc" data-testid="records">
				{screen}
			</div>
		</RecordsNav.Provider>
	);
}

/* ------------------------------------------------------------------------ */
/* The hub                                                                   */
/* ------------------------------------------------------------------------ */

const VIEWS: readonly { id: RecordsHubView; label: string }[] = [
	{ id: "missions", label: "Missions" },
	{ id: "maps", label: "Maps" },
	{ id: "ranking", label: "Ranking" },
	{ id: "recent", label: "Recent records" },
	{ id: "gauntlet", label: "Gauntlet" },
];

function RecordsHub({
	route,
	shared,
}: {
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
}) {
	const { index } = shared;
	// The top of the all-time ranking, with the signed-in merc's own row.
	const top = useTimerAnswer(
		index.status === "ready" ? "/ranking?period=all&offset=0&limit=5" : null,
		parseTimerRanking
	);
	const you = top.data?.you ?? null;
	const mySteamId = shared.mySteamId ?? you?.steamId ?? null;

	const views = (
		<div aria-label="Records" className="rn-picks rc-views" role="tablist">
			{VIEWS.map((view) => (
				<RecordsTab
					href={recordsHref({ ...route, view: view.id })}
					key={view.id}
					label={view.label}
					on={route.view === view.id}
				/>
			))}
		</div>
	);

	// The wall of maps is game data, so it stands while the records load and
	// when the API has none.
	if (route.view === "maps" && index.status !== "ready") {
		return (
			<>
				{views}
				<MapsWall summaries={[]} />
			</>
		);
	}
	if (index.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}

	return (
		<>
			<section aria-label="About records" className="rn-brief rc-brief">
				<RecordsTotals />
				<YourCallout
					authenticated={shared.authenticated}
					mySteamId={mySteamId}
					you={you}
				/>
			</section>

			{views}

			{route.view === "maps" ? (
				<MapsWall summaries={index.data.missions} />
			) : null}
			{route.view === "missions" ? (
				<MissionsIndex
					index={index.data}
					mySteamId={mySteamId}
					route={route}
					shared={shared}
					top={top.data}
				/>
			) : null}
			{route.view === "ranking" ? (
				<RankingView mySteamId={mySteamId} route={route} shared={shared} />
			) : null}
			{route.view === "recent" ? (
				<RecentView limit={30} mySteamId={mySteamId} now={shared.now} />
			) : null}
			{route.view === "gauntlet" ? (
				<RecordsGauntlet mySteamId={mySteamId} now={shared.now} />
			) : null}
		</>
	);
}

function YourCallout({
	authenticated,
	mySteamId,
	you,
}: {
	authenticated: boolean;
	mySteamId: string | null;
	you: TimerRankingRow | null;
}) {
	if (you) {
		return (
			<RecordsLink
				className="rn-callout rc-callout"
				href={recordsHref({ kind: "player", steamId: you.steamId })}
			>
				<span>Your records</span>
				<strong>
					{ordinal(you.place)} · {formatNumber(you.points)} pts
				</strong>
				<span className="rc-callout__counts">
					<span>
						<b>{formatNumber(you.records)}</b> WR{you.records === 1 ? "" : "s"}
					</span>
					<span>
						<b>{formatNumber(you.runs)}</b> PB{you.runs === 1 ? "" : "s"}
					</span>
				</span>
				<TierTag tierId={you.tierId} />
			</RecordsLink>
		);
	}
	if (authenticated && mySteamId) {
		return (
			<RecordsLink
				className="rn-callout rc-callout"
				href={recordsHref({ kind: "player", steamId: mySteamId })}
			>
				<span>Your records</span>
				<strong>No time yet</strong>
			</RecordsLink>
		);
	}
	return (
		<div className="rn-callout rc-callout">
			<span>Your records</span>
			<strong>{authenticated ? "No time yet" : "Sign in to track"}</strong>
		</div>
	);
}
