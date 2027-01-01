"use client";

// Mode records on Records (/records?view=modes): each mode's own world
// records. Blitz, Elite Ops, Raid, Escort and Invasion keep the fastest
// clear of each map and each merc's best run; Civilian and Defend the Fort
// only the best run, as their clock ends every win; Expeditions, which never end,
// keep the longest run and the most waves and robots in one. Every number
// comes from the API (use-mode-records.ts). A mode, a span and a board show
// only with a row (board-gate.tsx); with no row at all the whole view is left
// out.

import {
	formatModeRecordValue,
	MODE_RECORD_STAT_RULES,
	type ModeRecordBoard,
	type ModeRecordPlaylist,
	type ModeRecordRow,
	type ModeRecordSpan,
	type ModeRecordsOfMode,
	playlistById,
} from "@renown/game-data";

import { useTimeZone } from "@/lib/time-zone/store";
import { useBoardsShown } from "../board-gate";
import { type RecordsRoute, recordsHref, timeAgo } from "../timer-view";
import { useModeRecords } from "../use-mode-records";
import { MapLink } from "./map-link";
import { PlaceCoin, RecordsTab } from "./records-parts";
import { RecordsWait, waits } from "./records-wait";
import { Coin, Rule } from "./shared";
import { SquadLine } from "./squad-line";

import "../../styles/mode-records.css";

const SPAN_LABELS: Readonly<Record<ModeRecordSpan, string>> = {
	all: "All time",
	week: "Last 7 days",
};

type HubRoute = Extract<RecordsRoute, { kind: "hub" }>;

function RecordRow({
	mySteamId,
	now,
	place,
	row,
	stat,
}: {
	mySteamId: string | null;
	now: number;
	place: number;
	row: ModeRecordRow;
	stat: ModeRecordBoard["stat"];
}) {
	const zone = useTimeZone();
	const mine =
		mySteamId !== null && row.squad.some((merc) => merc.steamId === mySteamId);
	const byMap = MODE_RECORD_STAT_RULES[stat].per === "map";
	// "492,179 damage": the number, then what it counts. A time has no words.
	const [amount, ...words] = formatModeRecordValue(stat, row.value).split(" ");
	return (
		<div className={`rn-row mdr-row ${mine ? "is-you" : ""}`}>
			<PlaceCoin place={place} />
			<span className="rn-row__name">
				{byMap ? (
					<span className="mdr-row__map">
						<MapLink mapId={row.map} />
					</span>
				) : null}
				<SquadLine
					className="mdr-row__squad"
					mySteamId={mySteamId}
					squad={row.squad}
				/>
				<small>
					{byMap ? null : (
						<>
							<MapLink mapId={row.map} /> ·{" "}
						</>
					)}
					{timeAgo(row.at, now, zone)}
				</small>
			</span>
			<span className="rn-row__value mdr-row__value">
				<b>
					{amount}
					{words.length > 0 ? <small> {words.join(" ")}</small> : null}
				</b>
			</span>
		</div>
	);
}

function RecordBoard({
	board,
	mySteamId,
	now,
}: {
	board: ModeRecordBoard;
	mySteamId: string | null;
	now: number;
}) {
	const rule = MODE_RECORD_STAT_RULES[board.stat];
	return (
		<section
			aria-label={rule.label}
			className="mdr-board"
			data-testid={`mode-board-${board.stat}`}
		>
			<Rule note={rule.note}>{rule.label}</Rule>
			<ol className="rn-rows">
				{board.rows.map((row, index) => (
					<li key={row.key}>
						<RecordRow
							mySteamId={mySteamId}
							now={now}
							place={rule.per === "map" ? 1 : index + 1}
							row={row}
							stat={board.stat}
						/>
					</li>
				))}
			</ol>
		</section>
	);
}

function pickMode(
	modes: readonly ModeRecordsOfMode[],
	wanted: string | null | undefined
): ModeRecordsOfMode | null {
	return modes.find((mode) => mode.playlistId === wanted) ?? modes[0] ?? null;
}

export function RecordsModes({
	mySteamId,
	now,
	route,
}: {
	mySteamId: string | null;
	now: number;
	route: HubRoute;
}) {
	const load = useModeRecords();
	const shown = useBoardsShown();
	if (waits(load)) {
		return <RecordsWait load={load} what="the mode records" />;
	}
	const data = load.status === "ready" ? load.data : null;
	const spans = (["all", "week"] as const).filter((each) =>
		shown("modes", data?.[each].modes ?? [])
	);
	const span = spans.find((id) => id === route.span) ?? spans[0];
	const modes = data && span ? data[span].modes : [];
	const mode = pickMode(modes, route.mode);
	if (!(span && mode)) {
		return null;
	}
	const playlist = playlistById(mode.playlistId);
	const href = (next: { mode?: ModeRecordPlaylist; span?: ModeRecordSpan }) =>
		recordsHref({
			...route,
			mode: next.mode ?? mode.playlistId,
			span: next.span ?? span,
			view: "modes",
		});
	return (
		<div
			className="mdr"
			data-accent={playlist.accent}
			data-testid="mode-records"
		>
			{modes.length > 1 ? (
				<div aria-label="Mode" className="rn-picks mdr-modes" role="tablist">
					{modes.map((entry) => (
						<RecordsTab
							href={href({ mode: entry.playlistId })}
							key={entry.playlistId}
							label={playlistById(entry.playlistId).label}
							on={entry.playlistId === mode.playlistId}
						/>
					))}
				</div>
			) : null}
			<header className="mdr-head">
				<Coin glyph={mode.playlistId} />
				<div>
					<h2>{playlist.label} records</h2>
					<p>{playlist.tagline}</p>
				</div>
				{spans.length > 1 ? (
					<div aria-label="Span" className="rn-picks mdr-spans" role="tablist">
						{spans.map((id) => (
							<RecordsTab
								href={href({ span: id })}
								key={id}
								label={SPAN_LABELS[id]}
								on={id === span}
							/>
						))}
					</div>
				) : null}
			</header>
			<div className="mdr-boards">
				{mode.boards.map((board) => (
					<RecordBoard
						board={board}
						key={board.stat}
						mySteamId={mySteamId}
						now={now}
					/>
				))}
			</div>
		</div>
	);
}
