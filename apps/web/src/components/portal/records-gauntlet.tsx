"use client";

// The Gauntlet board on Records (/records?view=gauntlet): the deepest
// Gauntlet runs of this Gauntlet week and of all time, by waves cleared.
// Every number comes from the API (use-gauntlet-board.ts); with no runs yet
// the board says so instead of showing made-up depths.

import {
	GAUNTLET_BOARD_LIMIT,
	GAUNTLET_MAX_STARS,
	GAUNTLET_PLAYLIST,
	GAUNTLET_WAVES_PER_STAR,
	type GauntletBoardRun,
	gauntletStars,
} from "@renown/game-data";

import { timeAgo } from "../timer-view";
import { useGauntletBoard } from "../use-gauntlet-board";
import { usePlayerStatSheet } from "../use-mvm-stats";
import { MapLink } from "./map-link";
import { PlaceCoin, RecordsLoading, RecordsUnavailable } from "./records-parts";
import { Coin, EmptyState, Glyph, Rule } from "./shared";

const STARS = Array.from(
	{ length: GAUNTLET_MAX_STARS },
	(_, index) => index + 1
);

function DepthStars({ stars }: { stars: number }) {
	return (
		<span
			aria-label={`${stars} of ${GAUNTLET_MAX_STARS} stars`}
			className="gb-stars"
			role="img"
		>
			{STARS.map((star) => (
				<span className={star <= stars ? "is-on" : ""} key={star}>
					<Glyph name="star" />
				</span>
			))}
		</span>
	);
}

function RunRow({
	mySteamId,
	now,
	place,
	run,
}: {
	mySteamId: string | null;
	now: number;
	place: number;
	run: GauntletBoardRun;
}) {
	const mine =
		mySteamId !== null && run.squad.some((merc) => merc.steamId === mySteamId);
	return (
		<div className={`rn-row gb-run ${mine ? "is-you" : ""}`}>
			<PlaceCoin place={place} />
			<span className="rn-row__name">
				<span className="gb-run__squad">
					{run.squad.map((merc, index) => (
						<span key={merc.steamId}>
							{index > 0 ? ", " : ""}
							{merc.steamId === mySteamId ? <b>You</b> : merc.displayName}
						</span>
					))}
				</span>
				<small>
					<MapLink mapId={run.map} /> · {timeAgo(run.at, now)}
				</small>
			</span>
			<span className="rn-row__value gb-run__depth">
				<b>
					{run.depth}
					<small> {run.depth === 1 ? "wave" : "waves"}</small>
				</b>
				<DepthStars stars={run.stars} />
			</span>
		</div>
	);
}

function Board({
	empty,
	mySteamId,
	now,
	runs,
	title,
}: {
	empty: string;
	mySteamId: string | null;
	now: number;
	runs: readonly GauntletBoardRun[];
	title: string;
}) {
	return (
		<section aria-label={title} className="gb-board">
			<Rule note={`Top ${GAUNTLET_BOARD_LIMIT} by waves cleared`}>{title}</Rule>
			{runs.length > 0 ? (
				<ol className="rn-rows">
					{runs.map((run, index) => (
						<li key={run.key}>
							<RunRow
								mySteamId={mySteamId}
								now={now}
								place={index + 1}
								run={run}
							/>
						</li>
					))}
				</ol>
			) : (
				<EmptyState title={empty}>
					A run lands here when it ends: a wipe with no Spare Parts left, or the
					map ending.
				</EmptyState>
			)}
		</section>
	);
}

/** The merc's deepest Gauntlet run, for their records profile; nothing
 * before their first run. */
export function GauntletBestLine({ steamId }: { steamId: string }) {
	const sheet = usePlayerStatSheet(steamId);
	const depth =
		sheet.status === "ready" ? (sheet.data.career.gauntletBestDepth ?? 0) : 0;
	if (depth <= 0) {
		return null;
	}
	return (
		<p className="rc-dossier__line gb-best" data-testid="gauntlet-best">
			<Glyph name="gauntlet" />
			Deepest Gauntlet run: {depth} {depth === 1 ? "wave" : "waves"}
			<DepthStars stars={gauntletStars(depth)} />
		</p>
	);
}

export function RecordsGauntlet({
	mySteamId,
	now,
}: {
	mySteamId: string | null;
	now: number;
}) {
	const board = useGauntletBoard();
	if (board.status === "loading") {
		return <RecordsLoading />;
	}
	if (board.status !== "ready") {
		return <RecordsUnavailable status={board.status} />;
	}
	return (
		<div className="gb" data-testid="gauntlet-board">
			<header className="gb-head">
				<Coin glyph="gauntlet" />
				<div>
					<h2>{GAUNTLET_PLAYLIST.label}</h2>
					<p>
						{GAUNTLET_PLAYLIST.tagline} One star per {GAUNTLET_WAVES_PER_STAR}{" "}
						waves cleared; the week's board starts over with the week's maps.
					</p>
				</div>
			</header>
			<div className="gb-boards">
				<Board
					empty="No Gauntlet runs this week yet"
					mySteamId={mySteamId}
					now={now}
					runs={board.data.today}
					title="Deepest this week"
				/>
				<Board
					empty="No Gauntlet runs yet"
					mySteamId={mySteamId}
					now={now}
					runs={board.data.allTime}
					title="Deepest of all time"
				/>
			</div>
		</div>
	);
}
