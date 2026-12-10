"use client";

// All of Renown in one strip on the records hub: every run on Renown's
// servers, all maps together (GET /api/renown/stats/maps, the one shared
// read of board-entities-store.ts). A board (board-gate.tsx): left out
// until the API answers with at least one run.

import "../../styles/map-stats.css";
import type { MapTotalsBoard } from "@renown/game-data";

import { formatHours, formatNumber } from "./shared";

/** The runs the strip counts: its rows. */
export function totalRuns(board: MapTotalsBoard | null): number {
	return board?.total.runs ?? 0;
}

/** The strip; its Board around it is the hub's (records-view.tsx). */
export function RecordsTotals({ board }: { board: MapTotalsBoard | null }) {
	const total = board?.total;
	if (!total) {
		return null;
	}
	const items: { label: string; value: string }[] = [
		{ label: "Played, all mercs", value: formatHours(total.mercSeconds) },
		{
			label: total.uniqueMercs === 1 ? "Merc deployed" : "Mercs deployed",
			value: formatNumber(total.uniqueMercs),
		},
		{ label: "Robots scrapped", value: formatNumber(total.robotsDestroyed) },
		{ label: "Waves cleared", value: formatNumber(total.wavesCleared) },
		{
			label: total.clears === 1 ? "Mission cleared" : "Missions cleared",
			value: formatNumber(total.clears),
		},
		{
			label: total.runs === 1 ? "Run fought" : "Runs fought",
			value: formatNumber(total.runs),
		},
	];
	if (total.tanksDestroyed !== null) {
		items.splice(3, 0, {
			label: "Tanks busted",
			value: formatNumber(total.tanksDestroyed),
		});
	}
	return (
		<section aria-labelledby="rc-totals" className="mp-section ms">
			<h3 className="mp-title" id="rc-totals">
				All of Renown
			</h3>
			<ul aria-label="Totals on every map" className="ms-strip">
				{items.map((item) => (
					<li key={item.label}>
						<b>{item.value}</b>
						<span>{item.label}</span>
					</li>
				))}
			</ul>
		</section>
	);
}
