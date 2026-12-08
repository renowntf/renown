"use client";

// Stats > Stat boards: the top 50 mercs of any one MvM stat (game-data
// mvm-stats.ts), career or season. Pick a stat by group; the top three
// stand on the podium and the rest follow as Name, Rank, value rows.
//
// Country filter: the API takes `country=XX` (useStatBoard's third
// argument), but the site has no shared country filter control yet
// (country-boards.ts has the codes and names only). Add it here once the
// country boards ship their filter.

import type {
	CatalogStatKey,
	SeasonConfig,
	StatScope,
} from "@renown/game-data";
import { useState } from "react";

import {
	boardStatOf,
	DEFAULT_BOARD_STAT,
	scopeLabel,
	shownNumbers,
	statHeading,
	statPickerGroups,
} from "../mvm-stats-view";
import { recordsHref } from "../timer-view";
import { useStatBoard } from "../use-mvm-stats";
import { BOARD_FAILED } from "./board-failed";
import { ScopePicks } from "./mvm-stats";
import { Podium, type PodiumPlace } from "./podium";
import { EmptyState, Rule } from "./shared";

import "../../styles/level-boards.css";
import "../../styles/mvm-stats.css";

const PICKER = statPickerGroups();

function playerHref(steamId: string): string {
	return recordsHref({ kind: "player", steamId });
}

export function MvmStatBoards({
	mySteamId,
	season,
}: {
	mySteamId: string | null;
	/** The running season, from the season config, to name the season scope. */
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const [stat, setStat] = useState<CatalogStatKey>(DEFAULT_BOARD_STAT);
	const [scope, setScope] = useState<StatScope>("career");
	const board = useStatBoard(stat, scope);
	const heading = statHeading(stat);
	const answer = board.status === "ready" ? board.data : null;
	const rows = answer?.rows ?? [];
	const seasonNumber = answer?.seasonNumber ?? 0;

	const places: PodiumPlace[] = rows.slice(0, 3).map((row) => {
		const shown = shownNumbers(stat, row.value);
		return {
			detail: shown.short ?? undefined,
			href: playerHref(row.steamId),
			key: `${stat}-${scope}-${row.steamId}`,
			name: row.displayName,
			plainName: row.displayName,
			steamId: row.steamId,
			unit: heading.unit,
			value: shown.full,
			you: row.steamId === mySteamId,
		};
	});
	const rest = rows.slice(3);

	return (
		<section
			aria-label="Stat boards"
			className="mv mv--boards"
			data-testid="mvm-stat-boards"
		>
			<Rule note={scopeLabel(scope, seasonNumber, season)}>Stat boards</Rule>
			<div className="mv-bar">
				<label className="lb-weapon mv-pick">
					<span className="lb-weapon__label">Stat</span>
					<select
						className="rn-input"
						onChange={(event) => setStat(boardStatOf(event.target.value))}
						value={stat}
					>
						{PICKER.map((group) => (
							<optgroup key={group.id} label={group.label}>
								{group.stats.map((entry) => (
									<option key={entry.id} value={entry.id}>
										{entry.label}
									</option>
								))}
							</optgroup>
						))}
					</select>
				</label>
				<ScopePicks
					label="Career or season"
					onScope={setScope}
					scope={scope}
					season={season}
					seasonNumber={seasonNumber}
				/>
			</div>
			<p className="lb-title">
				<b>{heading.label}</b>
				<small>Top 50 · {heading.unit}</small>
			</p>
			{board.status === "missing" ? (
				<EmptyState title={BOARD_FAILED.title}>{BOARD_FAILED.line}</EmptyState>
			) : (
				<Podium
					entries={places}
					key={`${stat}-${scope}`}
					loading={board.status === "loading"}
					openLabel="Play a run to take it"
				/>
			)}
			{rest.length > 0 ? (
				<ol className="rn-rows lb-rows" start={rest[0]?.rank}>
					{rest.map((row) => {
						const shown = shownNumbers(stat, row.value);
						return (
							<li
								className={`rn-row ${row.steamId === mySteamId ? "is-on" : ""}`}
								key={row.steamId}
							>
								<span className="rn-row__pos" data-rank={row.rank}>
									{row.rank}
								</span>
								<span className="rn-row__name">
									<a href={playerHref(row.steamId)}>{row.displayName}</a>
								</span>
								<span
									className="rn-row__value"
									title={shown.short ?? undefined}
								>
									{shown.full}
									<small>
										{heading.unit}
										{shown.short ? ` · ${shown.short}` : ""}
									</small>
								</span>
							</li>
						);
					})}
				</ol>
			) : null}
		</section>
	);
}
