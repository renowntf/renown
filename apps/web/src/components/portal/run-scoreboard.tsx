"use client";

// The run report's scoreboard: what the merc did in this one run, as the
// in-game MvM scoreboard counts it and more (game-data mvm-stats.ts
// RUN_STAT_KEYS). Runs from before the full stats have none, and then
// nothing shows.

import type { RunScoreboard } from "@renown/game-data";

import { scoreboardSections } from "../mvm-stats-view";
import { StatGroups } from "./mvm-stats";

import "../../styles/mvm-stats.css";

export function RunScoreboardPanel({
	scoreboard,
	tone = "paper",
}: {
	scoreboard: RunScoreboard | undefined;
	tone?: "dark" | "paper";
}) {
	const sections = scoreboardSections(scoreboard);
	if (sections.length === 0) {
		return null;
	}
	return (
		<section
			aria-label="Scoreboard, this run"
			className="mv-run"
			data-testid="run-scoreboard"
			data-tone={tone}
		>
			<h3 className="mv-run__title">Scoreboard, this run</h3>
			<StatGroups sections={sections} tone={tone} />
		</section>
	);
}
