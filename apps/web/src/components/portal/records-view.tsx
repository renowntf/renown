"use client";

// Records: timed missions, kept the way surf and jump servers keep them.
// World records and season records for every mission, track and squad size,
// personal bests, a points ranking and a feed of new records; and what was
// the Stats page until 12 Dec 2026: the leaderboards, the MvM stats and the
// merc's own achievements, classes and weapons. Every number comes from the
// API. Each view and board is a board (board-gate.tsx): with no rows it is
// left out whole, and a view asked for that has none opens the first view
// that has some. The open view says when its answer is on its way or did not
// come (records-wait.tsx).

import {
	openViews,
	type PortalSnapshot,
	pickerShown,
	pickShown,
	RECORDS_VIEWS,
	type SeasonConfig,
	type TimerRankingRow,
} from "@renown/game-data";
import { type ReactNode, useContext, useEffect } from "react";
import { useSeeded } from "../answer-seed";
import { indexRead, mapsRead } from "../board-entities-store";
import { Board, useBoardsShown } from "../board-gate";
import { useBoardKinds } from "../records-gate-store";
import { useShared } from "../shared-answer";
import { useTabSlide } from "../tab-slide";

import {
	oldStatsHashHref,
	ordinal,
	parseRecordsLocation,
	parseTimerIndex,
	parseTimerRanking,
	type RecordsHubView,
	type RecordsRoute,
	recordsHref,
} from "../timer-view";
import { loadAgain } from "../use-load-again";
import { useTimerAnswer } from "../use-timer";
import { useWaitOver } from "../use-wait-over";
import {
	RecordsBoard,
	RecordsGauntlet,
	RecordsMap,
	RecordsModes,
	RecordsPlayer,
	RecordsRun,
} from "./lazy-records";
import { RecordsBriefWait, RecordsTabsWait } from "./records-hub-wait";
import { MapsWall } from "./records-maps";
import {
	RecordsLink,
	RecordsNav,
	type RecordsShared,
	RecordsTab,
	RecordsTabs,
	TierTag,
} from "./records-parts";
import { RecordsTotals, totalRuns } from "./records-totals";
import { MissionsIndex } from "./records-view-missions";
import { RankingView } from "./records-view-ranking";
import { RecentView } from "./records-view-recent";
import { firstWait, RecordsWait } from "./records-wait";
import { RecordsRegion } from "./region-filter";
import { formatNumber } from "./shared";
import { type StatsViewId, useStatsTabs } from "./stats-tabs";

import "../../styles/timer.css";
import "../../styles/map-profile.css";
import "../../styles/records.css";

/** The screens of the views that were the Stats sub-tabs. */
export type StatsScreens = Record<StatsViewId, ReactNode>;

export function RecordsView({
	authenticated,
	location,
	mySteamId,
	now,
	onNavigate,
	season,
	snapshot,
	stats,
}: {
	authenticated: boolean;
	/** The records address on screen: path and query. */
	location: string;
	mySteamId: string | null;
	now: number;
	onNavigate: (href: string) => void;
	/** The running season, from the season config: names a period, and is the season until the API says. */
	season: Pick<SeasonConfig, "id" | "label">;
	snapshot: PortalSnapshot;
	stats: StatsScreens;
}) {
	// An old /stats#achievements link (sent here by /stats) opens its view.
	useEffect(() => {
		const fromHash = () => {
			const href = oldStatsHashHref(window.location.hash);
			if (href && window.location.pathname === "/records") {
				window.history.replaceState(null, "", href);
				onNavigate(href);
			}
		};
		fromHash();
		window.addEventListener("hashchange", fromHash);
		return () => window.removeEventListener("hashchange", fromHash);
	}, [onNavigate]);
	const url = new URL(location, "https://renown.tf");
	const route = parseRecordsLocation(url.pathname, url.search);
	const index = useTimerAnswer(
		"",
		parseTimerIndex,
		useSeeded(indexRead)?.value ?? null
	);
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
			screen = (
				<RecordsHub
					route={route}
					shared={shared}
					snapshot={snapshot}
					stats={stats}
				/>
			);
	}
	const region =
		route.kind === "hub" || route.kind === "board" ? route.region : null;
	return (
		<RecordsNav.Provider value={onNavigate}>
			<RecordsRegion.Provider value={region ?? null}>
				<div className="rn-view rc" data-testid="records">
					{screen}
					{/* A phone: a pull down at the top presses it too. */}
					<button
						className="rn-btn rn-btn--sm rn-reload"
						data-reload=""
						onClick={loadAgain}
						type="button"
					>
						Load again
					</button>
				</div>
			</RecordsRegion.Provider>
		</RecordsNav.Provider>
	);
}

/* ------------------------------------------------------------------------ */
/* The hub                                                                   */
/* ------------------------------------------------------------------------ */

const LABELS: Record<RecordsHubView, string> = {
	achievements: "Achievements",
	classes: "Classes and weapons",
	gauntlet: "Gauntlet",
	leaderboards: "Leaderboards",
	maps: "Maps",
	missions: "Missions",
	modes: "Modes",
	mvm: "MvM stats",
	ranking: "Ranking",
	recent: "Recent records",
};

/** Leaderboards' name while it holds no leaderboard, only Right now and
 *  Latest runs. */
const ACTIVITY_LABEL = "Activity";

/** The views that read the records index before they can show. */
const TIMED_VIEWS: readonly RecordsHubView[] = ["missions", "ranking"];

function isStatsView(view: RecordsHubView): view is StatsViewId {
	return (
		view === "achievements" ||
		view === "classes" ||
		view === "leaderboards" ||
		view === "mvm"
	);
}

function RecordsHub({
	route,
	shared,
	snapshot,
	stats,
}: {
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
	snapshot: PortalSnapshot;
	stats: StatsScreens;
}) {
	const { index } = shared;
	// The run totals of the brief at the top are asked with the records
	// index, not after the hub shows, so the brief is less often late.
	const maps = useShared(mapsRead);
	const { answered, value: kinds } = useBoardKinds();
	// Until the API says what there is, the brief and the views keep their
	// places over the wall of maps.
	const waitOver = useWaitOver();
	const tabsWait = !(answered || waitOver);
	const briefWaits = tabsWait || (kinds.runs && !(maps.answered || waitOver));
	const statsTabs = useStatsTabs(snapshot, shared.authenticated);
	// The top of the all-time ranking, with the signed-in merc's own row.
	const top = useTimerAnswer(
		index.status === "ready" ? "/ranking?period=all&offset=0&limit=5" : null,
		parseTimerRanking
	);
	const you = top.data?.you ?? null;
	const mySteamId = shared.mySteamId ?? you?.steamId ?? null;
	// The old Stats views also ask their own boards, as Stats did.
	const open = openViews(RECORDS_VIEWS, kinds).filter(
		(id) => !isStatsView(id) || statsTabs.open[id]
	);
	const view = pickShown(open, route.view);
	const navigate = useContext(RecordsNav);
	const hrefOf = (id: RecordsHubView) => recordsHref({ ...route, view: id });
	const slide = useTabSlide<RecordsHubView>({
		ids: open,
		onPick: (id) => navigate?.(hrefOf(id)),
		value: view ?? "maps",
	});
	// Missions and Ranking read the records index first.
	const waitOf = (id: RecordsHubView) =>
		TIMED_VIEWS.includes(id) ? firstWait(index) : null;
	if (view === null || waitOf(view)?.status === "missing") {
		return null;
	}

	const pageOf = (id: RecordsHubView) => {
		const wait = waitOf(id);
		const shownRoute = { ...route, view: id };
		return (
			<>
				{id === "maps" ? (
					<MapsWall
						lettered={answered || route.view === "maps"}
						summaries={index.data?.missions ?? []}
					/>
				) : null}
				<RecordsWait load={wait} what={`the ${id}`} />
				{id === "missions" && index.data ? (
					<MissionsIndex
						index={index.data}
						mySteamId={mySteamId}
						route={shownRoute}
						shared={shared}
						top={top.data}
					/>
				) : null}
				{id === "ranking" && !wait ? (
					<RankingView
						mySteamId={mySteamId}
						route={shownRoute}
						shared={shared}
					/>
				) : null}
				{id === "recent" ? (
					<RecentView limit={30} mySteamId={mySteamId} now={shared.now} />
				) : null}
				{id === "gauntlet" ? (
					<RecordsGauntlet mySteamId={mySteamId} now={shared.now} />
				) : null}
				{id === "modes" ? (
					<RecordsModes
						mySteamId={mySteamId}
						now={shared.now}
						route={shownRoute}
					/>
				) : null}
				{isStatsView(id) ? stats[id] : null}
			</>
		);
	};

	return (
		<>
			{briefWaits ? <RecordsBriefWait /> : <HubBrief you={you} />}

			{tabsWait ? <RecordsTabsWait /> : null}

			{/* With one view left there is nothing to pick. */}
			{pickerShown(open) ? (
				<RecordsTabs row={slide.row}>
					{open.map((id) => (
						<RecordsTab
							href={hrefOf(id)}
							key={id}
							label={
								id === "leaderboards" && !statsTabs.leaderboards
									? ACTIVITY_LABEL
									: LABELS[id]
							}
							on={slide.open === id}
						/>
					))}
				</RecordsTabs>
			) : null}

			{slide.shown.map((id) => (
				<div className="rn-slide-page" key={id} {...slide.pane(id)}>
					{pageOf(id)}
				</div>
			))}
		</>
	);
}

/** All of Renown and your records over the hub, each while it has rows;
 *  with neither, no strip. */
function HubBrief({ you }: { you: TimerRankingRow | null }) {
	const shown = useBoardsShown();
	const maps = useShared(mapsRead).value;
	const mine = you ? [you] : [];
	if (!(shown("runs", totalRuns(maps)) || shown("timer", mine))) {
		return null;
	}
	return (
		<section aria-label="About records" className="rn-brief rc-brief">
			<Board kind="runs" rows={totalRuns(maps)}>
				<RecordsTotals board={maps} />
			</Board>
			<Board kind="timer" rows={mine}>
				{you ? <YourCallout you={you} /> : null}
			</Board>
		</section>
	);
}

/** The signed-in merc's place in the ranking, the way in to their records. */
function YourCallout({ you }: { you: TimerRankingRow }) {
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
