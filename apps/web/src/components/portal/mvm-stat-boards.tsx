"use client";

// Stats > Stat boards: the top 50 mercs of any one MvM stat (game-data
// mvm-stats.ts), career or season. Pick a stat by group; the top three
// stand on the podium and the rest follow as Name, Rank, value rows.
//
// A board (board-gate.tsx, kind mvmStats): left out whole until the chosen
// stat has rows. The picker lists only the stats and scopes with rows, from
// the community totals (one read). While a picked board is on its way, or did
// not load, the pickers stay.
//
// One region's mercs (region-filter.tsx): a picked region keeps the board,
// and the picker, with no rows.

import {
	type CatalogStatKey,
	pickerShown,
	type SeasonConfig,
	STAT_SCOPES,
	type StatScope,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";
import { useContext, useId } from "react";

import { Board } from "../board-gate";

import {
	boardStatOf,
	DEFAULT_BOARD_STAT,
	scopeLabel,
	shownNumbers,
	statHeading,
	statPickerGroups,
	statsWithRows,
} from "../mvm-stats-view";
import { SkelLines } from "../skeleton-bars";
import { recordsHref } from "../timer-view";
import { useCommunityStats, useStatBoard } from "../use-mvm-stats";
import { ScopePicks } from "./mvm-stats";
import { Podium, type PodiumPlace } from "./podium";
import { RecordsLink } from "./records-parts";
import { RecordsRegion, RegionEmpty, RegionPicker } from "./region-filter";
import { Rule } from "./shared";
import { TfDropdown } from "./tf-dropdown";

import "../../styles/level-boards.css";
import "../../styles/mvm-stats.css";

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
	const [picked, setStat] = useBackState<CatalogStatKey>(
		"mvm:board-stat",
		DEFAULT_BOARD_STAT
	);
	const [pickedScope, setScope] = useBackState<StatScope>(
		"mvm:board-scope",
		"career"
	);
	const statLabelId = useId();
	const region = useContext(RecordsRegion);
	const community = useCommunityStats();
	const totals = community.status === "ready" ? community.data : null;
	const scopes = STAT_SCOPES.filter(
		(entry) => totals && statsWithRows(totals[entry]).length > 0
	);
	const scope = scopes.includes(pickedScope) ? pickedScope : scopes[0];
	const shown = totals && scope ? statsWithRows(totals[scope]) : [];
	const stat = shown.includes(picked) ? picked : (shown[0] ?? picked);
	const board = useStatBoard(stat, scope ?? "career", null, region);
	const heading = statHeading(stat);
	const answer = board.status === "ready" ? board.data : null;
	const rows = answer?.rows ?? [];
	const seasonNumber = answer?.seasonNumber ?? 0;

	const places: PodiumPlace[] = rows.slice(0, 3).map((row) => {
		const numbers = shownNumbers(stat, row.value);
		return {
			detail: numbers.short ?? undefined,
			href: playerHref(row.steamId),
			key: `${stat}-${scope}-${row.steamId}`,
			name: row.displayName,
			plainName: row.displayName,
			steamId: row.steamId,
			unit: heading.unit,
			value: numbers.full,
			you: row.steamId === mySteamId,
		};
	});
	const rest = rows.slice(3);
	const unread = board.status === "loading" || board.status === "failed";
	const boardRows = region || unread ? 1 : rows;

	return (
		<Board kind="mvmStats" rows={shown.length > 0 ? boardRows : []}>
			<section
				aria-label="Stat boards"
				className="mv mv--boards"
				data-testid="mvm-stat-boards"
			>
				<Rule note={scopeLabel(scope ?? "career", seasonNumber, season)}>
					Stat boards
				</Rule>
				<div className="mv-bar">
					{/* One stat with rows: its heading below says which. */}
					{pickerShown(shown) ? (
						<div className="lb-weapon mv-pick">
							<span className="lb-weapon__label" id={statLabelId}>
								Stat
							</span>
							<TfDropdown<string>
								label="Stat"
								labelId={statLabelId}
								onChange={(next) => setStat(boardStatOf(next))}
								options={statPickerGroups(shown).flatMap((group) =>
									group.stats.map((entry) => ({
										group: group.label,
										label: entry.label,
										value: entry.id,
									}))
								)}
								size="sm"
								value={stat}
							/>
						</div>
					) : null}
					<ScopePicks
						label="Career or season"
						onScope={setScope}
						scope={scope ?? "career"}
						scopes={scopes}
						season={season}
						seasonNumber={seasonNumber}
					/>
					<RegionPicker />
				</div>
				<p className="lb-title">
					<b>{heading.label}</b>
					<small>Top 50 · {heading.unit}</small>
				</p>
				{board.status === "loading" ? (
					<SkelLines
						height={40}
						label="Reading the board"
						widths={["100%", "100%", "100%"]}
					/>
				) : null}
				{board.status === "failed" ? (
					<div className="rn-callout" role="alert">
						<strong>This board did not load.</strong>
						<button
							className="rn-btn rn-btn--sm"
							onClick={board.retry}
							type="button"
						>
							Try again
						</button>
					</div>
				) : null}
				<Podium entries={places} key={`${stat}-${scope}`} />
				{region && answer && rows.length === 0 ? (
					<RegionEmpty region={region} />
				) : null}
				{rest.length > 0 ? (
					<ol className="rn-rows lb-rows" start={rest[0]?.rank}>
						{rest.map((row) => {
							const numbers = shownNumbers(stat, row.value);
							return (
								<li
									className={`rn-row ${row.steamId === mySteamId ? "is-on" : ""}`}
									key={row.steamId}
								>
									<span className="rn-row__pos" data-rank={row.rank}>
										{row.rank}
									</span>
									<span className="rn-row__name">
										<RecordsLink href={playerHref(row.steamId)}>
											{row.displayName}
										</RecordsLink>
									</span>
									<span
										className="rn-row__value"
										title={numbers.short ?? undefined}
									>
										{numbers.full}
										<small>
											{heading.unit}
											{numbers.short ? ` · ${numbers.short}` : ""}
										</small>
									</span>
								</li>
							);
						})}
					</ol>
				) : null}
			</section>
		</Board>
	);
}
