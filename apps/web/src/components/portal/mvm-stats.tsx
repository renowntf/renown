"use client";

// MvM stats, grouped Combat to Survival (game-data mvm-stats.ts): the
// signed-in merc's sheet on Stats > My stats, a merc's shelf on their public
// page, and every merc added up on Stats > All mercs. Each stat shows every
// digit, its unit and, for big numbers, a short form (140.3B). Each sheet is
// a board (kind mvmStats): with nothing counted it is left out whole.

import type {
	PlayerStatSheet,
	SeasonConfig,
	StatScope,
} from "@renown/game-data";
import {
	formatStatFull,
	formatStatShort,
	pickerShown,
	STAT_SCOPES,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";

import { zoneDay } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import {
	communitySections,
	type StatSection,
	scopeLabel,
	scopesWithRows,
	statSections,
} from "../mvm-stats-view";
import { useBoardOpen } from "../records-gate-store";
import { useCommunityStats, usePlayerStatSheet } from "../use-mvm-stats";
import { AuthStrip, Rule } from "./shared";

import "../../styles/mvm-stats.css";

/** Career or Season: only the scopes with rows, and no picker for one. */
export function ScopePicks({
	label,
	onScope,
	scope,
	scopes = STAT_SCOPES,
	season,
	seasonNumber,
}: {
	label: string;
	onScope: (scope: StatScope) => void;
	scope: StatScope;
	/** The scopes with rows. */
	scopes?: readonly StatScope[];
	/** The running season, from the season config, to name the season scope. */
	season: Pick<SeasonConfig, "id" | "label">;
	seasonNumber: number;
}) {
	if (!pickerShown(scopes)) {
		return null;
	}
	return (
		<div aria-label={label} className="rn-picks mv-scope" role="tablist">
			{scopes.map((entry) => (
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

/** One merc's sheet with its Career and Season toggle, over the scopes that
 *  count anything; nothing at all while none does. */
function StatSheet({
	heading,
	season,
	sheet,
}: {
	heading: string;
	season: Pick<SeasonConfig, "id" | "label">;
	sheet: PlayerStatSheet;
}) {
	const zone = useTimeZone();
	const scopes = scopesWithRows(sheet);
	const [picked, setScope] = useBackState<StatScope>("mvm:own-scope", "career");
	const scope = scopes.includes(picked) ? picked : scopes[0];
	if (!scope) {
		return null;
	}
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
					scopes={scopes}
					season={season}
					seasonNumber={sheet.seasonNumber}
				/>
				{sheet.updatedAt ? (
					<small className="mv-bar__note">
						Updated {zoneDay(sheet.updatedAt, zone)}
					</small>
				) : null}
			</div>
			<StatGroups sections={statSections(sheet[scope])} />
		</section>
	);
}

/** Stats > My stats: the signed-in merc. Signed out, the sign-in strip; with
 *  no stats on record (or still reading), nothing. */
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
	const open = useBoardOpen("mvmStats");
	if (!authenticated) {
		return <AuthStrip what="see your MvM stats" />;
	}
	if (!(open && load.status === "ready")) {
		return null;
	}
	return <StatSheet heading="My stats" season={season} sheet={load.data} />;
}

/** A merc's public page: their sheet, left out while there is none. */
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
	const open = useBoardOpen("mvmStats");
	if (!(open && load.status === "ready")) {
		return null;
	}
	return (
		<StatSheet
			heading={`${displayName}'s MvM stats`}
			season={season}
			sheet={load.data}
		/>
	);
}

/** Stats > All mercs: every merc's totals added up, over the scopes that
 *  count anything; nothing while loading, failed or empty. */
export function CommunityMvmStats({
	season,
}: {
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const load = useCommunityStats();
	const open = useBoardOpen("mvmStats");
	const [picked, setScope] = useBackState<StatScope>("mvm:all-scope", "career");
	const answer = load.status === "ready" ? load.data : null;
	const scopes = answer ? scopesWithRows(answer, communitySections) : [];
	const scope = scopes.includes(picked) ? picked : scopes[0];
	if (!(open && answer && scope)) {
		return null;
	}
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
					scopes={scopes}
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
			<StatGroups sections={communitySections(answer[scope])} />
		</section>
	);
}
