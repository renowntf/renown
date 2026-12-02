"use client";

// Records: timed missions, kept the way surf and jump servers keep them.
// World records and season records for every mission, track and squad size,
// personal bests, a points ranking and a feed of new records. Every number
// comes from the API; an API from before timed records answers 404, and the
// screen then says so instead of showing made-up times.

import type {
	TimerFeedEntry,
	TimerIndex,
	TimerMissionSummary,
	TimerRanking,
	TimerRankingRow,
	TimerSquadMember,
	TimerTrack,
} from "@renown/game-data";
import {
	findMapById,
	formatTimeDelta,
	TIMER_ALL_TIME,
	TIMER_CATEGORY_LABELS,
	TIMER_TRACK_LABELS,
	TIMER_TRACKS,
} from "@renown/game-data";
import Image from "next/image";
import { type ReactNode, useState } from "react";

import { mapHeroImage } from "../playlist-data";
import {
	boardHref,
	ordinal,
	parseRecordsLocation,
	parseTimerFeed,
	parseTimerIndex,
	parseTimerRanking,
	periodLabel,
	type RecordsHubView,
	type RecordsRoute,
	recordsHref,
	timeAgo,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { RecordsBoard } from "./records-board";
import {
	Pager,
	PlaceCoin,
	RecordsLink,
	RecordsLoading,
	RecordsNav,
	type RecordsShared,
	RecordsTab,
	RecordsUnavailable,
	RunTime,
	SquadNames,
	TierTag,
	TrackChip,
} from "./records-parts";
import { RecordsMap } from "./records-map";
import { RecordsPlayer } from "./records-player";
import { RecordsRun } from "./records-run";
import { Breakable, EmptyState, formatNumber, Rule } from "./shared";

const RANKING_PAGE = 50;

export function RecordsView({
	authenticated,
	location,
	mySteamId,
	now,
	onNavigate,
	seasonFallback,
}: {
	authenticated: boolean;
	/** The records address on screen: path and query. */
	location: string;
	mySteamId: string | null;
	now: number;
	onNavigate: (href: string) => void;
	seasonFallback: string;
}) {
	const url = new URL(location, "https://renown.tf");
	const route = parseRecordsLocation(url.pathname, url.search);
	const index = useTimerAnswer("", parseTimerIndex);
	const shared: RecordsShared = {
		authenticated,
		index,
		mySteamId,
		now,
		seasonId: index.data?.seasonId || seasonFallback,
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
	{ id: "ranking", label: "Ranking" },
	{ id: "recent", label: "Recent records" },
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

	if (index.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}

	return (
		<>
			<section aria-label="About records" className="rn-brief rc-brief">
				<div>
					<p className="rn-eyebrow">Timed missions</p>
					<p className="rn-lede">
						Every clear is timed to the millisecond, from the first wave
						starting to the last wave cleared. Take a record by beating its
						time. Your points come from your place on every board.
					</p>
				</div>
				<YourCallout
					authenticated={shared.authenticated}
					mySteamId={mySteamId}
					you={you}
				/>
			</section>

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

/* ---------- Missions ---------- */

function holderLine(
	summary: { squad: readonly TimerSquadMember[] } | null
): string {
	if (!summary) {
		return "";
	}
	const names = summary.squad
		.filter((member) => member.fromStart)
		.map((member) => member.displayName);
	if (names.length <= 2) {
		return names.join(" and ");
	}
	return `${names[0]} and ${names.length - 1} more`;
}

/** One mission and its timed tracks, the way a surf map lists its main
 * course and bonuses: one photo, then a row of times for every track. */
interface MissionGroup {
	mapId: string;
	missionId: string;
	title: string;
	tracks: TimerMissionSummary[];
}

function groupMissions(
	missions: readonly TimerMissionSummary[]
): MissionGroup[] {
	const groups = new Map<string, MissionGroup>();
	for (const mission of missions) {
		let group = groups.get(mission.missionId);
		if (!group) {
			group = {
				mapId: mission.mapId,
				missionId: mission.missionId,
				title: mission.title,
				tracks: [],
			};
			groups.set(mission.missionId, group);
		}
		group.tracks.push(mission);
	}
	const order = (track: TimerTrack) => TIMER_TRACKS.indexOf(track);
	for (const group of groups.values()) {
		group.tracks.sort((a, b) => order(a.track) - order(b.track));
	}
	return [...groups.values()];
}

function MissionCard({
	group,
	seasonId,
}: {
	group: MissionGroup;
	seasonId: string;
}) {
	const first = group.tracks[0];
	const href = boardHref(group.missionId, first.track);
	const map = findMapById(group.mapId)?.label ?? group.mapId;
	const finishers = group.tracks.reduce(
		(most, track) => Math.max(most, track.finishers),
		0
	);
	return (
		<article className="rn-paper rc-card" data-tracks={group.tracks.length}>
			<RecordsLink className="rc-card__photo" href={href}>
				<Image
					alt=""
					fill
					sizes="(max-width: 760px) 90vw, 260px"
					src={mapHeroImage(group.mapId)}
				/>
				<span className="rc-card__plate">
					<span className="rc-card__map">{map}</span>
					<span className="rc-card__title">
						<Breakable text={group.title} />
					</span>
				</span>
			</RecordsLink>
			<div className="rc-card__body">
				<h3 className="rc-sr">{group.title}</h3>
				<div className="rc-card__head" aria-hidden="true">
					<span>Track</span>
					<span>World record</span>
					<span>{periodLabel(seasonId)}</span>
					<span>Your best</span>
				</div>
				<ul className="rc-card__tracks">
					{group.tracks.map((mission) => (
						<TrackLine
							key={mission.track}
							mission={mission}
							seasonId={seasonId}
						/>
					))}
				</ul>
				<p className="rc-card__foot">
					<span>
						{finishers > 0
							? `${formatNumber(finishers)} merc${finishers === 1 ? "" : "s"} on the boards`
							: "Nobody has finished yet"}
					</span>
					<RecordsLink
						className="rc-card__maplink"
						href={recordsHref({ kind: "map", mapId: group.mapId })}
					>
						{map} profile
					</RecordsLink>
				</p>
			</div>
		</article>
	);
}

/** One track of a mission: its record, season record and your best. */
function TrackLine({
	mission,
	seasonId,
}: {
	mission: TimerMissionSummary;
	seasonId: string;
}) {
	const href = boardHref(mission.missionId, mission.track);
	const record = mission.record;
	const gap = record && mission.you ? mission.you.timeMs - record.timeMs : null;
	return (
		<li
			data-track={mission.track}
			data-wr={mission.you?.place === 1 ? "you" : undefined}
		>
			<RecordsLink className="rc-line" href={href}>
				<span className="rc-line__track">
					<TrackChip track={mission.track} />
					<small>
						{mission.waves} wave{mission.waves === 1 ? "" : "s"}
					</small>
				</span>
				{record ? (
					<>
						<span className="rc-line__cell is-wr">
							<b className="rc-line__label">World record</b>
							<RunTime ms={record.timeMs} />
							<small>{holderLine(record)}</small>
						</span>
						<span className="rc-line__cell">
							<b className="rc-line__label">{periodLabel(seasonId)}</b>
							{mission.seasonRecord ? (
								<>
									<RunTime ms={mission.seasonRecord.timeMs} />
									<small>
										{mission.seasonRecord.runId === record.runId
											? "Same run as the WR"
											: holderLine(mission.seasonRecord)}
									</small>
								</>
							) : (
								<small>Open this season</small>
							)}
						</span>
						<span className="rc-line__cell is-pb">
							<b className="rc-line__label">Your best</b>
							{mission.you ? (
								<>
									<RunTime ms={mission.you.timeMs} />
									<small>
										{mission.you.place === 1 ? (
											"You hold the record"
										) : (
											<>
												<span className="rc-delta" data-sign="behind">
													{formatTimeDelta(gap ?? 0)}
												</span>{" "}
												· {ordinal(mission.you.place)} of{" "}
												{formatNumber(mission.finishers)}
											</>
										)}
									</small>
								</>
							) : (
								<small>No time yet</small>
							)}
						</span>
					</>
				) : (
					<span className="rc-line__empty">No time yet. Be the first.</span>
				)}
				<span aria-hidden="true" className="rc-line__go">
					›
				</span>
			</RecordsLink>
		</li>
	);
}

function MissionsIndex({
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
								seasonId={shared.seasonId}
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
					>
						{index.missions.length === 0
							? "Boards appear here once the first timed mission is cleared."
							: null}
					</EmptyState>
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
									<RankingRow compact mySteamId={mySteamId} row={row} />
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

/* ---------- Ranking ---------- */

function RankingRow({
	compact = false,
	mySteamId,
	row,
}: {
	compact?: boolean;
	mySteamId: string | null;
	row: TimerRankingRow;
}) {
	return (
		<RecordsLink
			className={`rn-row rc-rank ${row.steamId === mySteamId ? "is-you" : ""} ${compact ? "is-compact" : ""}`}
			href={recordsHref({ kind: "player", steamId: row.steamId })}
		>
			<PlaceCoin place={row.place} />
			<span className="rn-row__name">
				{row.displayName}
				<small>
					<TierTag tierId={row.tierId} />
					{compact ? null : (
						<span className="rc-rank__more rc-show-phone">
							{row.records > 0
								? `${row.records} record${row.records === 1 ? "" : "s"} · `
								: ""}
							{row.runs} board{row.runs === 1 ? "" : "s"}
						</span>
					)}
				</small>
			</span>
			<span className="rn-row__value rc-rank__points">
				{formatNumber(row.points)}
				<small>pts</small>
			</span>
			{compact ? null : (
				<>
					<span className="rc-num rc-hide-phone">{row.records}</span>
					<span className="rc-num rc-hide-phone">{row.runs}</span>
				</>
			)}
		</RecordsLink>
	);
}

function RankingRows({
	loading,
	mySteamId,
	onPage,
	page,
	period,
	ranking,
}: {
	loading: boolean;
	mySteamId: string | null;
	onPage: (page: number) => void;
	page: number;
	period: string;
	ranking: TimerRanking;
}) {
	if (ranking.rows.length === 0) {
		return (
			<EmptyState
				title={`Nobody is ranked for ${periodLabel(period).toLowerCase()} yet`}
			>
				The first timed clear puts its squad on the ranking.
			</EmptyState>
		);
	}
	const { you } = ranking;
	const youShown =
		you !== null && ranking.rows.some((row) => row.steamId === you.steamId);
	const pages = Math.max(1, Math.ceil(ranking.ranked / RANKING_PAGE));
	return (
		<>
			<div aria-hidden="true" className="rc-colhead rc-rank">
				<span>Merc</span>
				<span>Points</span>
				<span className="rc-hide-phone">Records</span>
				<span className="rc-hide-phone">Boards</span>
			</div>
			<ol className="rn-rows" data-loading={loading}>
				{ranking.rows.map((row) => (
					<li key={row.steamId}>
						<RankingRow mySteamId={mySteamId} row={row} />
					</li>
				))}
			</ol>
			{you && !youShown ? (
				<div className="rc-pinned">
					<p>Your place</p>
					<RankingRow mySteamId={mySteamId} row={you} />
				</div>
			) : null}
			<Pager onPage={onPage} page={page} pages={pages} />
		</>
	);
}

function RankingView({
	mySteamId,
	route,
	shared,
}: {
	mySteamId: string | null;
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
}) {
	const [page, setPage] = useState(1);
	const [pageFor, setPageFor] = useState(route.period);
	if (pageFor !== route.period) {
		setPageFor(route.period);
		setPage(1);
	}
	const ranking = useTimerAnswer(
		`/ranking?period=${encodeURIComponent(route.period)}&offset=${(page - 1) * RANKING_PAGE}&limit=${RANKING_PAGE}`,
		parseTimerRanking
	);
	const data = ranking.data ?? ranking.previous;
	const periods = [TIMER_ALL_TIME, shared.seasonId];
	return (
		<section aria-label="Ranking">
			<Rule
				note={data ? `${formatNumber(data.ranked)} mercs ranked` : undefined}
			>
				Ranking
			</Rule>
			<div className="sv-bar">
				<div aria-label="Period" className="rn-picks" role="tablist">
					{periods.map((period) => (
						<RecordsTab
							href={recordsHref({ ...route, period })}
							key={period}
							label={periodLabel(period)}
							on={route.period === period}
						/>
					))}
				</div>
				<p className="rc-hint">
					Points come from every personal best: more for a higher place, and a
					bonus for the top ten of each board.
				</p>
			</div>
			{ranking.status === "loading" && !data ? <RecordsLoading /> : null}
			{ranking.status === "missing" ||
			ranking.status === "error" ||
			ranking.status === "offline" ? (
				<RecordsUnavailable status={ranking.status} />
			) : null}
			{data && ranking.status !== "missing" ? (
				<RankingRows
					loading={ranking.status === "loading"}
					mySteamId={mySteamId}
					onPage={setPage}
					page={page}
					period={route.period}
					ranking={data}
				/>
			) : null}
		</section>
	);
}

/* ---------- Recent records ---------- */

const KIND_LABELS: Readonly<Record<TimerFeedEntry["kind"], string>> = {
	"first-clear": "First clear",
	record: "New record",
	"season-record": "Season record",
};

function FeedRow({
	compact,
	entry,
	mySteamId,
	now,
}: {
	compact: boolean;
	entry: TimerFeedEntry;
	mySteamId: string | null;
	now: number;
}) {
	return (
		<RecordsLink
			className={`rn-row rc-feed ${compact ? "is-compact" : ""}`}
			href={recordsHref({ kind: "run", runId: entry.runId })}
		>
			<span className="rc-feed__kind" data-kind={entry.kind}>
				{KIND_LABELS[entry.kind]}
			</span>
			<span className="rn-row__name">
				<span className="rc-feed__title">
					<span>
						<Breakable text={entry.title} />
					</span>
					{compact ? null : <TrackChip track={entry.track} />}
					{entry.category === "any" || compact ? null : (
						<span className="rc-feed__cat">
							{TIMER_CATEGORY_LABELS[entry.category]}
						</span>
					)}
				</span>
				<small>
					{compact ? (
						holderLine(entry)
					) : (
						<SquadNames squad={entry.squad} you={mySteamId} />
					)}
				</small>
			</span>
			<span className="rn-row__value">
				<RunTime ms={entry.timeMs} />
				<small>
					{entry.gainMs ? (
						<span className="rc-delta" data-sign="ahead">
							{formatTimeDelta(-entry.gainMs)}
						</span>
					) : (
						"First time"
					)}
					{compact ? ` · ${timeAgo(entry.finishedAt, now)}` : null}
				</small>
				{compact ? null : (
					<small className="rc-show-phone">
						{timeAgo(entry.finishedAt, now)}
					</small>
				)}
			</span>
			{compact ? null : (
				<span className="rc-feed__ago rc-hide-phone">
					{timeAgo(entry.finishedAt, now)}
				</span>
			)}
		</RecordsLink>
	);
}

function RecentView({
	compact = false,
	limit,
	mySteamId,
	now,
}: {
	compact?: boolean;
	limit: number;
	mySteamId: string | null;
	now: number;
}) {
	const feed = useTimerAnswer(`/recent?limit=${limit}`, parseTimerFeed);
	if (
		feed.status === "missing" ||
		feed.status === "error" ||
		feed.status === "offline"
	) {
		return <RecordsUnavailable status={feed.status} />;
	}
	let body = <RecordsLoading />;
	if (feed.data && feed.data.length > 0) {
		body = (
			<ol className="rn-rows">
				{feed.data.map((entry) => (
					<li key={`${entry.runId}:${entry.kind}:${entry.category}`}>
						<FeedRow
							compact={compact}
							entry={entry}
							mySteamId={mySteamId}
							now={now}
						/>
					</li>
				))}
			</ol>
		);
	} else if (feed.data) {
		body = (
			<EmptyState title="No records yet">
				The first timed clear of a mission sets its record.
			</EmptyState>
		);
	}
	if (compact) {
		return body;
	}
	return (
		<section aria-label="Recent records">
			<Rule note="Newest first">Recent records</Rule>
			{body}
		</section>
	);
}
