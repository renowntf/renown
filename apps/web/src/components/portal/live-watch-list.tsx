"use client";

// The public half of the live page (/live): every running match on a public
// server, each leading to its own watch page (/live/<serverId>) with the
// map from above. With none running it lists the last finished ones, each
// leading to its run report while that page is open, and a way to Play.

import {
	aotMissionSide,
	ENDLESS_SURVIVAL_LABEL,
	findMapById,
	isEndlessSurvival,
	isPlaylistId,
	liveMatchNow,
	liveMatchSeconds,
	playlistById,
	type WatchListMatch,
	type WatchRecentMatch,
	watchMatchPath,
} from "@renown/game-data";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";

import { useTimeZone } from "@/lib/time-zone/store";
import { FundingLine } from "../funding-line";
import { mapThumbnail } from "../map-photos";
import { DIFFICULTY_LABELS } from "../playlist-data";
import { timeAgo } from "../timer-words";
import { LIST_CLOCK_REACH_MS, useWatchListState } from "../use-watch";
import { AotTags } from "./aot-tags";
import { formatDuration } from "./shared";

const MODE_LABELS: Readonly<Record<WatchListMatch["mode"], string>> = {
	aot: "Attack on Teufort",
	expedition: "Expedition",
	rift: "Mann vs. Machine",
};

/** What the match is: its playlist, or else its mode. */
function kindOf(match: {
	mode: WatchListMatch["mode"];
	playlistId?: string | null;
}) {
	return match.playlistId && isPlaylistId(match.playlistId)
		? playlistById(match.playlistId).label
		: MODE_LABELS[match.mode];
}

/** "Wave 3 of 7", "Endless survival", or the phase when it says more. */
export function watchProgress(match: WatchListMatch): string {
	if (match.phase === "won") {
		return "Mission clear";
	}
	if (match.phase === "lost") {
		return "Overrun";
	}
	if (isEndlessSurvival(match)) {
		return ENDLESS_SURVIVAL_LABEL;
	}
	return match.waves
		? `Wave ${match.wave} of ${match.waves}`
		: `Wave ${match.wave}`;
}

function MatchCard({
	lead,
	match,
	now,
}: {
	/** The first card: its photo is the page's largest paint, so it is asked
	 *  for at once and first, not lazily. */
	lead: boolean;
	match: WatchListMatch;
	now: number;
}) {
	const map = findMapById(match.mapId)?.label ?? match.mapId;
	// Play time only, as on the match page.
	const seconds = liveMatchSeconds(match, now, LIST_CLOCK_REACH_MS);
	const facts = [
		kindOf(match),
		match.difficulty
			? (DIFFICULTY_LABELS[match.difficulty] ?? match.difficulty)
			: null,
	].filter(Boolean);
	return (
		<li>
			<Link
				className="lv-watch__card"
				data-testid="live-watch-match"
				href={watchMatchPath(match.serverId) as Route}
			>
				<span className="lv-watch__photo">
					<Image
						alt=""
						fetchPriority={lead ? "high" : undefined}
						fill
						loading={lead ? "eager" : undefined}
						sizes="(max-width: 760px) 100vw, 360px"
						src={mapThumbnail(match.mapId)}
					/>
					<span className="lv-watch__lamp">Live</span>
				</span>
				<span className="lv-watch__text">
					<b>{match.missionTitle || map}</b>
					<span>{match.missionTitle ? map : null}</span>
					<small>{facts.join(", ")}</small>
					<AotTags side={aotMissionSide(match)} size="sm" />
				</span>
				<span className="lv-watch__nums">
					<span>
						<b>{watchProgress(match)}</b>
					</span>
					<span>
						{match.players} of {match.maxPlayers} mercs
					</span>
					<span role="timer">{formatDuration(seconds)}</span>
				</span>
				<span className="rn-btn rn-btn--sm rn-btn--go lv-watch__go">Watch</span>
			</Link>
		</li>
	);
}

function RecentCard({ match, now }: { match: WatchRecentMatch; now: number }) {
	const zone = useTimeZone();
	const map = findMapById(match.mapId)?.label ?? match.mapId;
	const body = (
		<>
			<span className="lv-watch__photo is-small">
				<Image alt="" fill sizes="120px" src={mapThumbnail(match.mapId)} />
			</span>
			<span className="lv-watch__text">
				<b>{match.missionTitle || map}</b>
				<small>
					{[
						match.missionTitle ? map : null,
						MODE_LABELS[match.mode],
						match.completed
							? "cleared"
							: match.wave > 0
								? `reached wave ${match.wave}`
								: null,
						`${match.players} ${match.players === 1 ? "merc" : "mercs"}`,
					]
						.filter(Boolean)
						.join(", ")}
				</small>
				<AotTags side={aotMissionSide(match)} size="sm" />
			</span>
			<span className="lv-watch__when">
				{timeAgo(match.endedAt, now, zone)}
			</span>
		</>
	);
	return (
		<li>
			{match.runPath ? (
				<Link
					className="lv-watch__card is-recent"
					data-testid="live-watch-recent"
					href={match.runPath as Route}
				>
					{body}
				</Link>
			) : (
				<div
					className="lv-watch__card is-recent"
					data-testid="live-watch-recent"
				>
					{body}
				</div>
			)}
		</li>
	);
}

/** The way on from a list with nothing to watch. */
function PlayButton({ onOpenPlay }: { onOpenPlay: () => void }) {
	return (
		<button className="rn-btn rn-btn--go" onClick={onOpenPlay} type="button">
			Play
		</button>
	);
}

/** No list, as the API did not answer. The page asks again by itself. */
export function WatchFailed({
	inMatch,
	onOpenPlay,
}: {
	inMatch: boolean;
	onOpenPlay: () => void;
}) {
	return (
		<div className="lv-watch__quiet" data-testid="live-watch-failed">
			<h3>The live matches did not load</h3>
			<p>This page tries again every minute.</p>
			{inMatch ? null : <PlayButton onOpenPlay={onOpenPlay} />}
		</div>
	);
}

export function WatchList({
	exclude,
	inMatch,
	notice,
	now: deviceNow,
	onOpenPlay,
}: {
	/** Your own match's server: it is on the page already. */
	exclude?: string;
	inMatch: boolean;
	/** A line on top, as when the match asked for has ended. */
	notice?: string;
	now: number;
	onOpenPlay: () => void;
}) {
	const { failed, list } = useWatchListState();
	// Every time in the list is the API's (#474).
	const now = liveMatchNow(list ?? {}, deviceNow);
	const matches = (list?.matches ?? []).filter(
		(match) => match.serverId !== exclude
	);
	const recent = list?.recent ?? [];
	return (
		<section
			aria-labelledby="lv-watch-title"
			className="lv-watch"
			data-testid="live-watch"
		>
			<header className="lv-watch__head">
				<h2 id="lv-watch-title">
					{inMatch ? "Other live matches" : "Live matches"}
				</h2>
			</header>
			{notice ? (
				<p className="lv-watch__notice" role="status">
					{notice}
				</p>
			) : null}
			{list === null ? (
				failed ? (
					<WatchFailed inMatch={inMatch} onOpenPlay={onOpenPlay} />
				) : null
			) : matches.length > 0 ? (
				<ul aria-label="Running now" className="lv-watch__list">
					{matches.map((match, index) => (
						<MatchCard
							key={match.serverId}
							lead={index === 0}
							match={match}
							now={now}
						/>
					))}
				</ul>
			) : (
				<div className="lv-watch__quiet" data-testid="live-watch-quiet">
					<h3>
						{inMatch
							? "No other public match is on"
							: "No public match is on right now"}
					</h3>
					{recent.length > 0 ? (
						<>
							<p>The last ones played:</p>
							<ul aria-label="Just played" className="lv-watch__list is-recent">
								{recent.map((match) => (
									<RecentCard key={match.id} match={match} now={now} />
								))}
							</ul>
						</>
					) : null}
					{inMatch ? null : <PlayButton onOpenPlay={onOpenPlay} />}
				</div>
			)}
			<FundingLine />
		</section>
	);
}
