"use client";

// All of Renown in one strip on the records hub: every run on Renown's
// servers, all maps together (GET /api/renown/stats/maps). Hidden until the
// API answers with at least one run.

import "../../styles/map-stats.css";
import { useRenownTotals } from "../use-run-stats";
import { formatHours, formatNumber } from "./shared";

export function RecordsTotals() {
	const board = useRenownTotals();
	const total = board?.total;
	if (!total || total.runs === 0) {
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
