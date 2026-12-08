"use client";

// MvM stats, grouped Combat to Survival (game-data mvm-stats.ts): the
// signed-in merc's sheet on Stats > My stats, a merc's shelf on their public
// page, and every merc added up on Stats > All mercs. Each stat shows every
// digit, its unit and, for big numbers, a short form (140.3B).

import type {
	PlayerStatSheet,
	SeasonConfig,
	StatScope,
} from "@renown/game-data";
import {
	formatStatFull,
	formatStatShort,
	STAT_SCOPES,
} from "@renown/game-data";
import { useState } from "react";

import {
	communitySections,
	countedStats,
	type StatSection,
	scopeLabel,
	statSections,
} from "../mvm-stats-view";
import { useCommunityStats, usePlayerStatSheet } from "../use-mvm-stats";
import { AuthStrip, EmptyState, Rule } from "./shared";

import "../../styles/mvm-stats.css";

/** Career or Season. */
export function ScopePicks({
	label,
	onScope,
	scope,
	season,
	seasonNumber,
}: {
	label: string;
	onScope: (scope: StatScope) => void;
	scope: StatScope;
	/** The running season, from the season config, to name the season scope. */
	season: Pick<SeasonConfig, "id" | "label">;
	seasonNumber: number;
}) {
	return (
		<div aria-label={label} className="rn-picks mv-scope" role="tablist">
			{STAT_SCOPES.map((entry) => (
				<button
					aria-selected={scope === entry}
					className={scope === entry ? "is-on" : ""}
					key={entry}
					onClick={() => onScope(entry)}
					role="tab"
					type="button"
				>
					{scopeLabel(entry, seasonNumber, season)}
				</button>
			))}
		</div>
	);
}

/** The groups, one panel each, every stat a cell. */
export function StatGroups({
	sections,
	tone = "dark",
}: {
	sections: readonly StatSection[];
	/** "paper" on the run report's cream sheet. */
	tone?: "dark" | "paper";
}) {
	return (
		<div className="mv-groups" data-tone={tone}>
			{sections.map((section) => (
				<section
					aria-label={section.label}
					className="mv-group"
					data-group={section.id}
					key={section.id}
				>
					<h3 className="mv-group__title">{section.label}</h3>
					<dl className="mv-grid">
						{section.cells.map((cell) => (
							<div data-zero={cell.zero} key={cell.id} title={cell.source}>
								<dt>{cell.label}</dt>
								<dd>
									<b>{cell.full}</b>
									<small>
										{cell.unit}
										{cell.short ? <em>{cell.short}</em> : null}
									</small>
								</dd>
							</div>
						))}
					</dl>
				</section>
			))}
		</div>
	);
}

/** One merc's sheet with its Career and Season toggle. */
function StatSheet({
	heading,
	season,
	sheet,
}: {
	heading: string;
	season: Pick<SeasonConfig, "id" | "label">;
	sheet: PlayerStatSheet;
}) {
	const [scope, setScope] = useState<StatScope>("career");
	const sections = statSections(sheet[scope]);
	const counted = countedStats(sections);
	return (
		<section aria-label={heading} className="mv" data-testid="mvm-stat-sheet">
			<Rule note={scopeLabel(scope, sheet.seasonNumber, season)}>
				{heading}
			</Rule>
			<div className="mv-bar">
				<ScopePicks
					label="Career or season"
					onScope={setScope}
					scope={scope}
					season={season}
					seasonNumber={sheet.seasonNumber}
				/>
				{sheet.updatedAt ? (
					<small className="mv-bar__note">
						Updated {new Date(sheet.updatedAt).toLocaleDateString("en-GB")}
					</small>
				) : null}
			</div>
			{counted > 0 ? (
				<StatGroups sections={sections} />
			) : (
				<EmptyState
					title={
						scope === "season"
							? "Nothing counted this season yet"
							: "Nothing counted yet"
					}
				>
					Every robot, credit and heal in a run counts here.
				</EmptyState>
			)}
		</section>
	);
}

/** Stats > My stats: the signed-in merc. */
export function MyMvmStats({
	authenticated,
	season,
	steamId,
}: {
	authenticated: boolean;
	season: Pick<SeasonConfig, "id" | "label">;
	steamId: string | null;
}) {
	const load = usePlayerStatSheet(authenticated ? steamId : null);
	if (!authenticated) {
		return <AuthStrip what="see your MvM stats" />;
	}
	// The Steam ID comes with the party status, a moment after sign-in.
	if (load.status === "loading" || !steamId) {
		return <EmptyState title="Opening your stat sheet" />;
	}
	if (load.status !== "ready") {
		return (
			<EmptyState title="No stats on record yet">
				Play a mission: damage, robots, credits and heals count from the first
				wave.
			</EmptyState>
		);
	}
	return <StatSheet heading="My stats" season={season} sheet={load.data} />;
}

/** A merc's public page: their sheet, hidden while there is none. */
export function PlayerMvmStatsShelf({
	displayName,
	season,
	steamId,
}: {
	displayName: string;
	season: Pick<SeasonConfig, "id" | "label">;
	steamId: string;
}) {
	const load = usePlayerStatSheet(steamId);
	if (load.status !== "ready") {
		return null;
	}
	const anything =
		countedStats(statSections(load.data.career)) > 0 ||
		countedStats(statSections(load.data.season)) > 0;
	return anything ? (
		<StatSheet
			heading={`${displayName}'s MvM stats`}
			season={season}
			sheet={load.data}
		/>
	) : null;
}

/** Stats > All mercs: every merc's totals added up. */
export function CommunityMvmStats({
	season,
}: {
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const load = useCommunityStats();
	const [scope, setScope] = useState<StatScope>("career");
	if (load.status === "loading") {
		return <EmptyState title="Adding up every merc" />;
	}
	if (load.status !== "ready") {
		return (
			<EmptyState title="No totals yet">
				The totals fill in once the servers report the first runs.
			</EmptyState>
		);
	}
	const answer = load.data;
	const sections = communitySections(answer[scope]);
	return (
		<section
			aria-label="All mercs"
			className="mv mv--community"
			data-testid="mvm-community-stats"
		>
			<Rule note={scopeLabel(scope, answer.seasonNumber, season)}>
				All mercs
			</Rule>
			<div className="mv-bar">
				<ScopePicks
					label="Career or season"
					onScope={setScope}
					scope={scope}
					season={season}
					seasonNumber={answer.seasonNumber}
				/>
				<p className="mv-mercs">
					<b title={formatStatFull(answer.mercs)}>
						{formatStatShort(answer.mercs)}
					</b>
					<small>
						{answer.mercs === 1 ? "merc" : "mercs"} on record, every stat added
						up
					</small>
				</p>
			</div>
			{countedStats(sections) > 0 ? (
				<StatGroups sections={sections} />
			) : (
				<EmptyState title="Nothing counted this season yet" />
			)}
		</section>
	);
}
