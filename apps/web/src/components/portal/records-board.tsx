"use client";

// One board: a mission on one track, for one squad size and one period.
// The world record and the season record on top, then every run that is a
// merc's personal best, fastest first, like a timer server's !top.

import type {
	TimerBoard,
	TimerBoardRow,
	TimerCategory,
} from "@renown/game-data";
import {
	findMapById,
	TIMER_ALL_TIME,
	TIMER_CATEGORIES,
	TIMER_CATEGORY_LABELS,
	TIMER_TRACK_LABELS,
} from "@renown/game-data";
import Image from "next/image";
import { useContext } from "react";

import { mapHeroImage } from "../playlist-data";
import {
	BOARD_PAGE_SIZE,
	formatRunDate,
	ordinal,
	parseTimerBoard,
	periodLabel,
	type RecordsRoute,
	recordsHref,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import {
	Delta,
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
	TrackChip,
} from "./records-parts";
import { Breakable, EmptyState, formatNumber, Rule } from "./shared";

type BoardRoute = Extract<RecordsRoute, { kind: "board" }>;

function boardPath(
	route: BoardRoute,
	period: string,
	offset: number,
	limit: number
): string {
	const query = new URLSearchParams({
		category: route.category,
		limit: String(limit),
		missionId: route.missionId,
		offset: String(offset),
		period,
		track: route.track,
	});
	return `/board?${query.toString()}`;
}

const MAP_PREFIX = /^mvm_/;
const SEPARATORS = /[_-]+/g;

/** A mission id with no title from the API, made readable. */
function fallbackTitle(missionId: string): string {
	return missionId.replace(MAP_PREFIX, "").replaceAll(SEPARATORS, " ");
}

/** The rows of a board, with your own run pinned under them. */
function BoardRows({
	board,
	loading,
	route,
	you,
}: {
	board: TimerBoard;
	loading: boolean;
	route: BoardRoute;
	you: string | null;
}) {
	const navigate = useContext(RecordsNav);
	if (board.rows.length === 0) {
		return (
			<EmptyState title="No time yet, be the first">
				{route.category === "any" && route.period === TIMER_ALL_TIME
					? "Clear this mission on a Renown server and your squad's time opens the board."
					: `Nobody has a ${TIMER_CATEGORY_LABELS[route.category].toLowerCase()} time here for ${periodLabel(route.period).toLowerCase()}.`}
			</EmptyState>
		);
	}
	const yourRun = board.you;
	const youShown =
		yourRun !== null && board.rows.some((row) => row.runId === yourRun.runId);
	const pages = Math.max(1, Math.ceil(board.total / BOARD_PAGE_SIZE));
	return (
		<>
			<div aria-hidden="true" className="rc-colhead rc-run">
				<span>Squad</span>
				<span>Time</span>
				<span className="rc-hide-phone">Gap</span>
				<span className="rc-hide-phone">Points</span>
				<span className="rc-hide-phone">Date</span>
			</div>
			<ol className="rn-rows" data-loading={loading}>
				{board.rows.map((row) => (
					<li key={row.runId}>
						<BoardRow row={row} you={you} />
					</li>
				))}
			</ol>
			{yourRun && !youShown ? (
				<div className="rc-pinned">
					<p>Your best</p>
					<BoardRow row={yourRun} you={you} />
				</div>
			) : null}
			<Pager
				onPage={(page) => navigate(recordsHref({ ...route, page }))}
				page={route.page}
				pages={pages}
			/>
		</>
	);
}

function TopRun({
	empty,
	kind,
	label,
	row,
	you,
}: {
	empty: string;
	kind: "record" | "season" | "you";
	label: string;
	row: TimerBoardRow | null;
	you: string | null;
}) {
	return (
		<div className="rn-paper rc-top" data-kind={kind}>
			<p className="rc-top__label">{label}</p>
			{row ? (
				<>
					<RecordsLink
						className="rc-top__time"
						href={recordsHref({ kind: "run", runId: row.runId })}
					>
						<RunTime ms={row.timeMs} />
					</RecordsLink>
					<p className="rc-top__who">
						<SquadNames linked squad={row.squad} you={you} />
					</p>
					<p className="rc-top__when">
						{kind === "you" ? `${ordinal(row.place)} place · ` : null}
						{formatRunDate(row.finishedAt)}
					</p>
				</>
			) : (
				<p className="rc-top__none">{empty}</p>
			)}
		</div>
	);
}

function BoardRow({ row, you }: { row: TimerBoardRow; you: string | null }) {
	const mine =
		you !== null && row.squad.some((member) => member.steamId === you);
	return (
		<RecordsLink
			className={`rn-row rc-run ${mine ? "is-you" : ""}`}
			href={recordsHref({ kind: "run", runId: row.runId })}
			label={`${ordinal(row.place)} place, ${row.squad
				.filter((member) => member.fromStart)
				.map((member) => member.displayName)
				.join(", ")}. Open the run.`}
		>
			<PlaceCoin place={row.place} />
			<span className="rn-row__name">
				<SquadNames squad={row.squad} you={you} />
				<small className="rc-show-phone">{formatRunDate(row.finishedAt)}</small>
			</span>
			<span className="rc-run__time">
				<RunTime ms={row.timeMs} />
				<small className="rc-show-phone">
					{row.place === 1 ? "Record" : <Delta ms={row.gapMs} />}
				</small>
			</span>
			<span className="rc-run__gap rc-hide-phone">
				{row.place === 1 ? (
					<span className="rc-wr-mark">Record</span>
				) : (
					<Delta ms={row.gapMs} />
				)}
			</span>
			<span className="rc-num rc-hide-phone">{formatNumber(row.points)}</span>
			<span className="rc-run__date rc-hide-phone">
				{formatRunDate(row.finishedAt)}
			</span>
		</RecordsLink>
	);
}

export function RecordsBoard({
	route,
	shared,
}: {
	route: BoardRoute;
	shared: RecordsShared;
}) {
	const { index, seasonId } = shared;
	const offset = (route.page - 1) * BOARD_PAGE_SIZE;
	const ready = index.status === "ready";
	const board = useTimerAnswer(
		ready ? boardPath(route, route.period, offset, BOARD_PAGE_SIZE) : null,
		parseTimerBoard
	);
	const record = useTimerAnswer(
		ready ? boardPath(route, TIMER_ALL_TIME, 0, 1) : null,
		parseTimerBoard
	);
	const season = useTimerAnswer(
		ready && seasonId ? boardPath(route, seasonId, 0, 1) : null,
		parseTimerBoard
	);

	if (index.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}

	const summaries = index.data.missions.filter(
		(mission) => mission.missionId === route.missionId
	);
	const summary =
		summaries.find((mission) => mission.track === route.track) ?? null;
	const title = summary?.title ?? fallbackTitle(route.missionId);
	const mapId = summary?.mapId ?? "";
	const map = findMapById(mapId)?.label ?? mapId;
	// While another page or filter loads, the last one stays, dimmed.
	const shown: TimerBoard | null = board.data ?? board.previous;
	const you = shared.mySteamId;
	const yourRun = shown?.you ?? null;
	const periods = [TIMER_ALL_TIME, seasonId];
	const categoryWord =
		route.category === "any"
			? ""
			: ` (${TIMER_CATEGORY_LABELS[route.category]})`;

	return (
		<>
			<nav aria-label="Records" className="rc-crumbs">
				<RecordsLink
					href={recordsHref({
						kind: "hub",
						period: TIMER_ALL_TIME,
						track: null,
						view: "missions",
					})}
				>
					Records
				</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{title}</span>
			</nav>

			<header className="rc-head">
				<div className="rc-head__photo">
					<Image
						alt=""
						fill
						priority
						sizes="(max-width: 760px) 100vw, 1500px"
						src={mapHeroImage(mapId || undefined)}
					/>
				</div>
				<div className="rc-head__text">
					<p className="rn-eyebrow">
						{map ? (
							<>
								<RecordsLink
									className="rc-head__map"
									href={recordsHref({ kind: "map", mapId })}
								>
									{map}
								</RecordsLink>
								{" · "}
							</>
						) : null}
						{summary
							? `${summary.waves} wave${summary.waves === 1 ? "" : "s"}`
							: "Timed mission"}
					</p>
					<h2>
						<Breakable text={title} />
					</h2>
					<TrackChip track={route.track} />
				</div>
				{summaries.length > 1 ? (
					<div
						aria-label="Tracks"
						className="rn-picks rc-head__tracks"
						role="tablist"
					>
						{summaries.map((mission) => (
							<RecordsTab
								href={recordsHref({
									...route,
									page: 1,
									track: mission.track,
								})}
								key={mission.track}
								label={TIMER_TRACK_LABELS[mission.track]}
								on={mission.track === route.track}
							/>
						))}
					</div>
				) : null}
			</header>

			<section aria-label="Top times" className="rc-tops">
				<TopRun
					empty="No time yet, be the first"
					kind="record"
					label={`World record${categoryWord}`}
					row={record.data?.rows[0] ?? null}
					you={you}
				/>
				<TopRun
					empty="No time this season yet"
					kind="season"
					label={`${periodLabel(seasonId)} record${categoryWord}`}
					row={season.data?.rows[0] ?? null}
					you={you}
				/>
				{shared.authenticated ? (
					<TopRun
						empty="No time on this board yet"
						kind="you"
						label={`Your best, ${periodLabel(route.period).toLowerCase()}`}
						row={yourRun}
						you={you}
					/>
				) : null}
			</section>

			<section aria-label="Leaderboard">
				<Rule
					note={
						shown
							? `${formatNumber(shown.finishers)} merc${shown.finishers === 1 ? "" : "s"} · ${formatNumber(shown.total)} run${shown.total === 1 ? "" : "s"}`
							: undefined
					}
				>
					Leaderboard
				</Rule>
				<div className="rc-controls">
					<div aria-label="Squad size" className="rn-picks" role="tablist">
						{TIMER_CATEGORIES.map((category: TimerCategory) => (
							<RecordsTab
								href={recordsHref({ ...route, category, page: 1 })}
								key={category}
								label={TIMER_CATEGORY_LABELS[category]}
								on={route.category === category}
							/>
						))}
					</div>
					<div aria-label="Period" className="rn-picks" role="tablist">
						{periods.map((period) => (
							<RecordsTab
								href={recordsHref({ ...route, page: 1, period })}
								key={period}
								label={periodLabel(period)}
								on={route.period === period}
							/>
						))}
					</div>
				</div>

				{board.status === "loading" && !shown ? <RecordsLoading /> : null}
				{board.status === "error" || board.status === "offline" ? (
					<RecordsUnavailable status={board.status} />
				) : null}
				{board.status === "missing" ? (
					<EmptyState title="No time yet, be the first">
						Clear this mission on a Renown server and your squad's time opens
						the board.
					</EmptyState>
				) : null}
				{shown && board.status !== "missing" && board.status !== "error" ? (
					<BoardRows
						board={shown}
						loading={board.status === "loading"}
						route={route}
						you={you}
					/>
				) : null}
			</section>
		</>
	);
}
