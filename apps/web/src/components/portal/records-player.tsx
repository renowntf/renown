"use client";

// One merc's records: rank title, points and place, and every personal best
// with its place, its season best and its sum of best.

import type { TimerPersonalBest, TimerRankingRow } from "@renown/game-data";
import { sumOfBest, TIMER_ALL_TIME } from "@renown/game-data";

import {
	boardHref,
	formatRunDate,
	ordinal,
	parseTimerPlayer,
	periodLabel,
	recordsHref,
} from "../timer-view";
import { ShowcaseShelf } from "../showcase";
import { usePlayerShowcase } from "../use-showcase";
import { useTimerAnswer } from "../use-timer";
import {
	Delta,
	PlaceCoin,
	RecordsLink,
	RecordsLoading,
	type RecordsShared,
	RecordsUnavailable,
	RunTime,
	TierTag,
	TrackChip,
} from "./records-parts";
import { EmptyState, formatNumber, Rule } from "./shared";

function Standing({
	label,
	row,
}: {
	label: string;
	row: TimerRankingRow | null;
}) {
	return (
		<div className="rn-panel rc-standing">
			<p className="rc-standing__label">{label}</p>
			{row ? (
				<>
					<p className="rc-standing__place">
						{ordinal(row.place)}
						<small>place</small>
					</p>
					<TierTag tierId={row.tierId} />
					<dl>
						<div>
							<dt>Points</dt>
							<dd>{formatNumber(row.points)}</dd>
						</div>
						<div>
							<dt>Records</dt>
							<dd>{row.records}</dd>
						</div>
						<div>
							<dt>Boards</dt>
							<dd>{row.runs}</dd>
						</div>
					</dl>
				</>
			) : (
				<p className="rc-standing__none">Not ranked yet</p>
			)}
		</div>
	);
}

function BestRow({
	best,
	seasonId,
}: {
	best: TimerPersonalBest;
	seasonId: string;
}) {
	const sum =
		best.bestSegmentsMs.length > 0 ? sumOfBest(best.bestSegmentsMs) : null;
	const href = boardHref(best.missionId, best.track, {
		category: best.category,
	});
	return (
		<li className="rn-row rc-pb">
			<PlaceCoin place={best.place} />
			<span className="rn-row__name">
				<RecordsLink className="rc-pb__title" href={href}>
					{best.title}
				</RecordsLink>
				<small>
					<TrackChip track={best.track} />
					<span>
						{ordinal(best.place)} of {formatNumber(best.finishers)} ·{" "}
						{formatNumber(best.points)} pts
					</span>
				</small>
			</span>
			<span className="rc-pb__cell">
				<small>Best</small>
				<RecordsLink
					href={recordsHref({ kind: "run", runId: best.runId })}
					label={`Personal best ${best.title}, open the run`}
				>
					<RunTime ms={best.timeMs} />
				</RecordsLink>
				<small className="rc-pb__date">{formatRunDate(best.finishedAt)}</small>
			</span>
			<span className="rc-pb__cell">
				<small>{periodLabel(seasonId)}</small>
				{best.seasonBestMs ? (
					<RunTime ms={best.seasonBestMs} />
				) : (
					<span className="rc-pb__none">No time</span>
				)}
			</span>
			<span className="rc-pb__cell">
				<small>Sum of best</small>
				{sum ? (
					<>
						<RunTime ms={sum} />
						{sum < best.timeMs ? <Delta ms={sum - best.timeMs} /> : null}
					</>
				) : (
					<span className="rc-pb__none">None</span>
				)}
			</span>
		</li>
	);
}

export function RecordsPlayer({
	shared,
	steamId,
}: {
	shared: RecordsShared;
	steamId: string;
}) {
	const { index, seasonId } = shared;
	const answer = useTimerAnswer(
		index.status === "ready" ? `/players/${encodeURIComponent(steamId)}` : null,
		parseTimerPlayer
	);
	const hub = recordsHref({
		kind: "hub",
		period: TIMER_ALL_TIME,
		track: null,
		view: "missions",
	});
	const mine = steamId === shared.mySteamId;
	const showcase = usePlayerShowcase(steamId);

	if (index.status === "loading" || answer.status === "loading") {
		return <RecordsLoading />;
	}
	if (index.status !== "ready") {
		return <RecordsUnavailable status={index.status} />;
	}
	if (answer.status === "missing") {
		return (
			<>
				<nav aria-label="Records" className="rc-crumbs">
					<RecordsLink href={hub}>Records</RecordsLink>
					<span aria-hidden="true">/</span>
					<span>{mine ? "Your records" : "Merc"}</span>
				</nav>
				<EmptyState
					title={mine ? "You have no timed runs yet" : "No timed runs yet"}
				>
					{mine
						? "Clear a mission from its first wave and your time lands on its board."
						: "This merc has not finished a timed mission yet."}{" "}
					<RecordsLink href={hub}>See the boards</RecordsLink>
				</EmptyState>
			</>
		);
	}
	if (answer.status !== "ready") {
		return <RecordsUnavailable status={answer.status} />;
	}

	const player = answer.data;
	const bests = [...player.personalBests].sort(
		(a, b) => a.place - b.place || a.title.localeCompare(b.title)
	);
	const records = bests.filter((best) => best.place === 1).length;
	const topTen = bests.filter((best) => best.place <= 10).length;

	return (
		<>
			<nav aria-label="Records" className="rc-crumbs">
				<RecordsLink href={hub}>Records</RecordsLink>
				<span aria-hidden="true">/</span>
				<span>{player.displayName}</span>
			</nav>

			<header className="rc-dossier">
				<div className="rc-dossier__who">
					<p className="rn-eyebrow">{mine ? "Your records" : "Merc records"}</p>
					<h2>{player.displayName}</h2>
					{player.ranking ? <TierTag tierId={player.ranking.tierId} /> : null}
					<p className="rc-dossier__line">
						{bests.length} personal best{bests.length === 1 ? "" : "s"} ·{" "}
						{records} world record{records === 1 ? "" : "s"} · {topTen} in a top
						ten
					</p>
				</div>
				<div className="rc-dossier__ranks">
					<Standing label="All time" row={player.ranking} />
					<Standing label={periodLabel(seasonId)} row={player.seasonRanking} />
				</div>
			</header>

			{showcase && showcase.length > 0 ? (
				<section aria-label="Showcase" className="rc-showcase">
					<Rule note="Picked by this merc">Showcase</Rule>
					<ShowcaseShelf keys={showcase} owner={player.displayName} />
				</section>
			) : null}

			<section aria-label="Personal bests">
				<Rule note="Best place first">Personal bests</Rule>
				{bests.length > 0 ? (
					<ol className="rn-rows rc-pbs">
						{bests.map((best) => (
							<BestRow
								best={best}
								key={`${best.missionId}:${best.track}:${best.category}`}
								seasonId={seasonId}
							/>
						))}
					</ol>
				) : (
					<EmptyState title="No personal bests yet" />
				)}
				<p className="rc-hint">
					Sum of best adds up the fastest each wave was ever cleared in, across
					all of this merc's runs on that board: the time a perfect run would
					take.
				</p>
			</section>
		</>
	);
}
