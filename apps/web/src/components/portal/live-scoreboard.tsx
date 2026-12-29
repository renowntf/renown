"use client";

// The full scoreboard of a live match, as TF2's own board when you hold Tab:
// every merc on RED with their Steam picture, name, class and each number
// the game server reports (live-scoreboard-rules.ts). It opens from the
// Squad on the live page and from the match bar on every screen
// (shell/queue-status-bar.tsx). It is the browser's own modal dialog: Esc,
// a click outside or Close shuts it. Wide screens get a centred board; a
// phone a bottom sheet at most half the screen tall that scrolls inside
// (styles/live-scoreboard.css).

import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import { aotMissionSide, findMapById } from "@renown/game-data";
import { useId, useRef } from "react";

import { ClassMark } from "../class-mark";
import { type ClassTeam, mercTeam } from "../class-mark-rules";
import {
	type ScoreColumn,
	scoreCell,
	scoreColumns,
	scorePlayers,
	scoreStage,
} from "./live-scoreboard-rules";
import { AotTags } from "./aot-tags";
import { isDeployed, isMercDown, mercStanding } from "./live-standing";

import "../../styles/live-scoreboard.css";

function MercCell({
	player,
	team,
}: {
	player: LiveMatchPlayer;
	team: ClassTeam;
}) {
	// The class, or what a merc still joining is doing before they play.
	const classLabel = mercStanding(player);
	const notes = [
		player.isYou ? "You" : null,
		player.bot ? "Bot" : null,
		player.classId && isDeployed(player) ? null : classLabel,
		isMercDown(player) ? "Down" : null,
	].filter(Boolean);
	return (
		<th className="lsb-merc" scope="row">
			<span className="lsb-merc__class" title={classLabel}>
				{player.classId ? (
					<ClassMark classId={player.classId} size={36} team={team} />
				) : (
					<>
						<i aria-hidden="true">?</i>
						<span className="sr-only">{classLabel}</span>
					</>
				)}
			</span>
			{player.avatarUrl ? (
				// biome-ignore lint/performance/noImgElement: a Steam avatar from another host
				<img
					alt=""
					className="lsb-merc__face"
					height={32}
					loading="lazy"
					src={player.avatarUrl}
					width={32}
				/>
			) : (
				<span aria-hidden="true" className="lsb-merc__face is-blank" />
			)}
			<span className="lsb-merc__name">
				{player.displayName}
				{notes.length > 0 ? <small>{notes.join(" · ")}</small> : null}
			</span>
		</th>
	);
}

function ScoreRow({
	columns,
	player,
	team,
}: {
	columns: readonly ScoreColumn[];
	player: LiveMatchPlayer;
	team: ClassTeam;
}) {
	return (
		<tr
			className={`lsb-row ${player.isYou ? "is-you" : ""} ${isMercDown(player) ? "is-down" : ""}`}
		>
			<MercCell player={player} team={team} />
			{columns.map((column) => {
				const cell = scoreCell(player, column.key);
				return (
					<td data-key={column.key} key={column.key}>
						<span aria-hidden="true" className="lsb-label">
							{column.short}
						</span>
						<span className="lsb-full">{cell.full}</span>
						<span className="lsb-short">{cell.short}</span>
					</td>
				);
			})}
		</tr>
	);
}

/** The board itself, also drawn by the tests. */
export function ScoreboardTable({ match }: { match: LiveMatch }) {
	const players = scorePlayers(match);
	const columns = scoreColumns(players);
	return (
		<table className="lsb-table" data-testid="live-scoreboard">
			<thead>
				<tr>
					<th scope="col">Merc</th>
					{columns.map((column) => (
						<th data-key={column.key} key={column.key} scope="col">
							{column.label}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{players.map((player) => (
					<ScoreRow
						columns={columns}
						key={player.id}
						player={player}
						team={mercTeam(match)}
					/>
				))}
			</tbody>
		</table>
	);
}

/** The Scoreboard button and the board it opens. Nothing while the match
 * has nobody on it. */
export function ScoreboardButton({
	className = "",
	match,
}: {
	className?: string;
	match: LiveMatch;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const titleId = `lsb-${useId().replace(/:/g, "")}`;
	if (match.players.length === 0) {
		return null;
	}
	const mapLabel = findMapById(match.mapId)?.label ?? match.mapId;
	const mercs = match.players.length;
	return (
		<>
			<button
				aria-haspopup="dialog"
				className={`rn-btn rn-btn--sm lsb-open ${className}`}
				data-testid="live-scoreboard-open"
				onClick={() => dialog.current?.showModal()}
				type="button"
			>
				Scoreboard
			</button>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the native dialog; the click is the backdrop's */}
			{/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: the native dialog's backdrop click closes it; Esc and the Close button do the same */}
			<dialog
				aria-labelledby={titleId}
				className="lsb"
				onClick={(event) => {
					// A click on the backdrop lands on the dialog itself.
					if (event.target === event.currentTarget) {
						event.currentTarget.close();
					}
				}}
				ref={dialog}
			>
				<header className="lsb-head">
					<div>
						<h2 id={titleId}>Scoreboard</h2>
						<p>
							{[
								match.missionTitle || mapLabel,
								scoreStage(match),
								`${mercs} ${mercs === 1 ? "merc" : "mercs"}`,
							].join(" · ")}
						</p>
						<AotTags side={aotMissionSide(match)} size="sm" />
					</div>
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => dialog.current?.close()}
						type="button"
					>
						Close
					</button>
				</header>
				<div className="lsb-body">
					<ScoreboardTable match={match} />
				</div>
			</dialog>
		</>
	);
}
