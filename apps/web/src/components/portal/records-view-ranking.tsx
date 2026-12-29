"use client";

// The Ranking view of the records hub: the points ranking for all time or the
// season, its top three on the podium, paged 50 at a time. A board
// (board-gate.tsx): nothing while it has no rows, loads or fails; the season
// is a choice only once it has a time. A picked region keeps the board, and
// the picker, with no rows (region-filter.tsx).

import type { TimerRanking, TimerRankingRow } from "@renown/game-data";
import {
	pickerShown,
	pickShown,
	playerRegionName,
	seasonHasTimes,
	TIMER_ALL_TIME,
} from "@renown/game-data";
import { useState } from "react";

import { Board } from "../board-gate";

import { CosmeticName, ProfileCard } from "../cosmetics/profile-card";
import type { CardLook } from "../cosmetics/types";
import { ShareBar } from "../share-bar";
import {
	ordinal,
	parseTimerRanking,
	periodInLine,
	periodLabel,
	type RecordsRoute,
	recordsHref,
} from "../timer-view";
import { useTimerAnswer } from "../use-timer";
import { Podium, type PodiumPlace } from "./podium";
import {
	Pager,
	PlaceCoin,
	RecordsLink,
	type RecordsShared,
	RecordsTab,
	TierTag,
} from "./records-parts";
import { useRowLooks } from "./records-view-looks";
import { RegionEmpty, RegionPicker } from "./region-filter";
import { formatNumber, Rule } from "./shared";

const RANKING_PAGE = 50;

export function RankingRow({
	compact = false,
	look,
	mySteamId,
	row,
}: {
	compact?: boolean;
	/** The merc's cosmetics: small avatar, name in its paint, title. */
	look?: CardLook;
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
				{look ? <ProfileCard look={look} size="row" /> : row.displayName}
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

/** The top three of the points ranking, on the podium. */
function RankingPodium({
	lookFor,
	mySteamId,
	periodWords,
	rows,
	sharePath,
}: {
	lookFor?: (row: TimerRankingRow) => CardLook;
	mySteamId: string | null;
	/** The period inside a line (periodInLine). */
	periodWords: string;
	rows: readonly TimerRankingRow[];
	sharePath: string;
}) {
	const places: PodiumPlace[] = rows.map((row) => ({
		avatarUrl: lookFor?.(row).avatarUrl ?? null,
		classId: row.classId ?? undefined,
		detail: `${row.records > 0 ? `${formatNumber(row.records)} record${row.records === 1 ? "" : "s"} · ` : ""}${formatNumber(row.runs)} board${row.runs === 1 ? "" : "s"}`,
		href: recordsHref({ kind: "player", steamId: row.steamId }),
		key: row.steamId,
		name: lookFor ? <CosmeticName look={lookFor(row)} /> : row.displayName,
		plainName: row.displayName,
		steamId: row.steamId,
		unit: "pts",
		value: formatNumber(row.points),
		you: row.steamId === mySteamId,
	}));
	const line = rows
		.map((row) => `${ordinal(row.place)} ${row.displayName}`)
		.join(", ");
	return (
		<Podium
			entries={places}
			footer={
				rows.length >= 3 ? (
					<ShareBar
						className="pd-share"
						path={sharePath}
						text={`Top 3 in the Renown time trials, ${periodWords}: ${line}. Think you can catch them?`}
						title="Renown records: top 3"
					/>
				) : null
			}
			link={RecordsLink}
		/>
	);
}

function RankingRows({
	loading,
	mySteamId,
	onPage,
	page,
	periodWords,
	ranking,
	sharePath,
}: {
	loading: boolean;
	mySteamId: string | null;
	onPage: (page: number) => void;
	page: number;
	/** The period inside a line (periodInLine). */
	periodWords: string;
	ranking: TimerRanking;
	sharePath: string;
}) {
	const lookFor = useRowLooks(
		ranking.you ? [...ranking.rows, ranking.you] : ranking.rows
	);
	const { you } = ranking;
	const youShown =
		you !== null && ranking.rows.some((row) => row.steamId === you.steamId);
	const pages = Math.max(1, Math.ceil(ranking.ranked / RANKING_PAGE));
	// The first page stands its top three on the podium; the list carries on
	// from fourth. Places, not the page number, decide, so a page that is
	// still loading never puts 51st on the podium.
	const podium = ranking.rows.filter((row) => row.place <= 3).slice(0, 3);
	const rest = ranking.rows.filter((row) => !podium.includes(row));
	return (
		<>
			{podium.length > 0 ? (
				<RankingPodium
					lookFor={lookFor}
					mySteamId={mySteamId}
					periodWords={periodWords}
					rows={podium}
					sharePath={sharePath}
				/>
			) : null}
			{rest.length > 0 ? (
				<>
					<div aria-hidden="true" className="rc-colhead rc-rank">
						<span>Merc</span>
						<span>Points</span>
						<span className="rc-hide-phone">Records</span>
						<span className="rc-hide-phone">Boards</span>
					</div>
					<ol className="rn-rows" data-loading={loading} start={rest[0]?.place}>
						{rest.map((row) => (
							<li key={row.steamId}>
								<RankingRow
									look={lookFor(row)}
									mySteamId={mySteamId}
									row={row}
								/>
							</li>
						))}
					</ol>
				</>
			) : null}
			{you && !youShown ? (
				<div className="rc-pinned">
					<p>Your place</p>
					<RankingRow look={lookFor(you)} mySteamId={mySteamId} row={you} />
				</div>
			) : null}
			<Pager onPage={onPage} page={page} pages={pages} />
		</>
	);
}

export function RankingView({
	mySteamId,
	route,
	shared,
}: {
	mySteamId: string | null;
	route: Extract<RecordsRoute, { kind: "hub" }>;
	shared: RecordsShared;
}) {
	// The season is a choice once it has a time; asked for before, the
	// ranking of all time shows.
	const periods = seasonHasTimes(shared.index.data)
		? [TIMER_ALL_TIME, shared.seasonId]
		: [TIMER_ALL_TIME];
	const period = pickShown(periods, route.period) ?? TIMER_ALL_TIME;
	const [page, setPage] = useState(1);
	const { region } = route;
	const list = `${period}/${region ?? ""}`;
	const [pageFor, setPageFor] = useState(list);
	if (pageFor !== list) {
		setPageFor(list);
		setPage(1);
	}
	const ranking = useTimerAnswer(
		`/ranking?period=${encodeURIComponent(period)}&offset=${(page - 1) * RANKING_PAGE}&limit=${RANKING_PAGE}${region ? `&region=${region}` : ""}`,
		parseTimerRanking
	);
	const data =
		ranking.status === "ready" || ranking.status === "loading"
			? (ranking.data ?? ranking.previous)
			: null;
	const periodWords = periodInLine(period, shared.season);
	return (
		<Board kind="timer" rows={region ? 1 : data?.rows}>
			<section aria-label="Ranking">
				<Rule
					note={
						data
							? `${formatNumber(data.ranked)} merc${data.ranked === 1 ? "" : "s"} ranked${pickerShown(periods) ? "" : `, ${periodWords}`}`
							: undefined
					}
				>
					Ranking
				</Rule>
				<div className="sv-bar">
					{pickerShown(periods) ? (
						<div aria-label="Period" className="rn-picks" role="tablist">
							{periods.map((entry) => (
								<RecordsTab
									href={recordsHref({ ...route, period: entry })}
									key={entry}
									label={periodLabel(entry, shared.season)}
									on={period === entry}
								/>
							))}
						</div>
					) : null}
					<RegionPicker />
				</div>
				{data ? (
					<RankingRows
						loading={ranking.status === "loading"}
						mySteamId={mySteamId}
						onPage={setPage}
						page={page}
						periodWords={
							region
								? `${periodWords}, ${playerRegionName(region)}`
								: periodWords
						}
						ranking={data}
						sharePath={
							region ? recordsHref({ ...route, period }) : "/records"
						}
					/>
				) : null}
				{region && ranking.data?.ranked === 0 ? (
					<RegionEmpty region={region} />
				) : null}
			</section>
		</Board>
	);
}
