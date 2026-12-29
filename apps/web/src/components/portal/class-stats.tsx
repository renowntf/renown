"use client";

// Class stats (issue #63, game-data class-stats.ts): the two stats of each
// class's own job, with the merc's place among every merc who has one. On
// Records > MvM stats for the signed-in merc, and on every merc's records
// page. It is an MvM stats board (kind mvmStats): a stat at 0, a class with
// none and a merc with none are left out, so nothing here is ever empty.

import type { SeasonConfig, StatScope } from "@renown/game-data";
import {
	type ClassStatCard,
	type ClassStatSheet,
	classStatCards,
	levelClassLabel,
	STAT_SCOPES,
	statDefinition,
	topPercent,
} from "@renown/game-data";
import { useBackState } from "@renown/ui/hooks/use-back";

import { Board } from "../board-gate";
import { ClassMark } from "../class-mark";
import { scopeLabel, shownNumbers, statHeading } from "../mvm-stats-view";
import { ordinal } from "../timer-view";
import { type StatLoad, usePlayerStatSheet } from "../use-mvm-stats";
import { ScopePicks } from "./mvm-stats";
import { formatNumber, Rule } from "./shared";

import "../../styles/mvm-stats.css";

/** The number of a class stat, and the merc's place under it. An API that
 *  sent no places leaves the unit there. */
function ClassStatCell({
	stat: { id, standing, value },
}: {
	stat: ClassStatCard["stats"][number];
}) {
	const { label, unit } = statHeading(id);
	const top = standing ? topPercent(standing) : null;
	return (
		<div title={statDefinition(id)?.source}>
			<dt>{label}</dt>
			<dd>
				<b>{shownNumbers(id, value).full}</b>
				<small>
					{standing
						? `${ordinal(standing.rank)} of ${formatNumber(standing.of)}`
						: unit}
					{top === null ? null : <em>Top {top}%</em>}
				</small>
			</dd>
		</div>
	);
}

/** One merc's class stats, with a Career and Season toggle over the scopes
 *  that count any. */
export function ClassStats({
	load,
	season,
}: {
	load: StatLoad<ClassStatSheet>;
	/** The running season, from the season config, to name the season scope. */
	season: Pick<SeasonConfig, "id" | "label">;
}) {
	const [picked, setScope] = useBackState<StatScope>(
		"mvm:class-scope",
		"career"
	);
	if (load.status !== "ready") {
		return null;
	}
	const sheet = load.data;
	const scopes = STAT_SCOPES.filter(
		(entry) => classStatCards(sheet, entry).length > 0
	);
	const scope = scopes.includes(picked) ? picked : scopes[0];
	if (!scope) {
		return null;
	}
	const cards = classStatCards(sheet, scope);
	return (
		<Board kind="mvmStats" rows={cards}>
			<section
				aria-label="Class stats"
				className="mv"
				data-testid="class-stats"
			>
				<Rule note={scopeLabel(scope, sheet.seasonNumber, season)}>
					Class stats
				</Rule>
				<ScopePicks
					label="Class stats, career or season"
					onScope={setScope}
					scope={scope}
					scopes={scopes}
					season={season}
					seasonNumber={sheet.seasonNumber}
				/>
				<div className="mv-classes">
					{cards.map(({ classId, stats }) => (
						<section
							aria-label={levelClassLabel(classId)}
							className="mv-group"
							key={classId}
						>
							<h3 className="mv-group__title mv-class__title">
								<ClassMark classId={classId} named size={40} />
								{levelClassLabel(classId)}
							</h3>
							<dl className="mv-grid mv-class__grid">
								{stats.map((stat) => (
									<ClassStatCell key={stat.id} stat={stat} />
								))}
							</dl>
						</section>
					))}
				</div>
			</section>
		</Board>
	);
}

/** Records > MvM stats: the signed-in merc's class stats, under My stats. */
export function MyClassStats({
	season,
	steamId,
}: {
	season: Pick<SeasonConfig, "id" | "label">;
	/** Null while signed out. */
	steamId: string | null;
}) {
	return <ClassStats load={usePlayerStatSheet(steamId)} season={season} />;
}
