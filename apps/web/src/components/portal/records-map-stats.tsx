"use client";

// A map's field report on its records page: what every run on Renown's
// servers adds up to there (runs, clears, waves, robots, mercs), each
// mission's win ratio and clear times, and the signed-in merc's own tour of
// the map. The numbers come from the run stats API (use-run-stats.ts); an API
// without them leaves the section out.

import type { CompetitiveLine, MissionTotals } from "@renown/game-data";

import "../../styles/map-stats.css";
import { useBoardShown } from "../board-gate";
import { timerMissionId } from "../timer-view";
import { useMapRunStats } from "../use-run-stats";
import { formatDuration, formatHours, formatNumber } from "./shared";

interface StatsMission {
	name: string;
	popfile: string;
}

function percent(ratio: number): string {
	return `${Math.round(ratio * 100)}%`;
}

/** A clear time, or nothing: a cell with no time is blank. */
function clearTime(value: number | null): string | null {
	return value === null ? null : formatDuration(value);
}

/** "mvm_decoy_advanced-pop" reads "Decoy Advanced" when the site does not
 *  know the mission. */
function missionLabel(key: string): string {
	return key
		.replace(/-pop$/, "")
		.replace(/^mvm_/, "")
		.split(/[_-]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

interface Row {
	key: string;
	line: CompetitiveLine | null;
	name: string;
	totals: MissionTotals | null;
}

function missionRows(
	missions: readonly StatsMission[],
	lines: readonly CompetitiveLine[],
	totals: readonly MissionTotals[]
): Row[] {
	const known = new Map(
		missions.map((mission) => [timerMissionId(mission.popfile), mission.name])
	);
	const keys = new Set<string>();
	for (const line of lines) {
		keys.add(line.key);
	}
	for (const entry of totals) {
		keys.add(entry.mission);
	}
	const order = [...known.keys()];
	return [...keys]
		.map((key) => ({
			key,
			line: lines.find((line) => line.key === key) ?? null,
			name: known.get(key) ?? missionLabel(key),
			totals: totals.find((entry) => entry.mission === key) ?? null,
		}))
		.filter((row) => (row.line?.attempts ?? 0) + (row.totals?.runs ?? 0) > 0)
		.sort((a, b) => {
			const left = order.indexOf(a.key);
			const right = order.indexOf(b.key);
			if (left !== right) {
				return (
					(left < 0 ? order.length : left) - (right < 0 ? order.length : right)
				);
			}
			return (b.line?.attempts ?? 0) - (a.line?.attempts ?? 0);
		});
}

export function RecordsMapStats({
	mapId,
	missions,
	steamId,
}: {
	mapId: string;
	missions: readonly StatsMission[];
	steamId: string | null;
}) {
	const stats = useMapRunStats(mapId, steamId);
	const totals = stats.totals?.map ?? null;
	const overall = stats.competitive?.overall ?? null;
	const runs = totals?.runs ?? overall?.attempts ?? 0;
	// A board (board-gate.tsx): no run on the map, no field report.
	const shown = useBoardShown("runs", runs);
	if (stats.status === "loading" || !shown) {
		return null;
	}
	const rows = missionRows(
		missions,
		stats.competitive?.missions ?? [],
		stats.totals?.missions ?? []
	);
	// Nobody has cleared the map: the two columns of clear times stay out.
	const cleared = rows.some(
		({ line }) =>
			clearTime(line?.averageClearSeconds ?? null) !== null ||
			clearTime(line?.bestClearSeconds ?? null) !== null
	);
	const mine = steamId
		? (stats.mine?.maps.find((line) => line.key === mapId) ?? null)
		: null;

	return (
		<section aria-labelledby="mp-stats" className="mp-section ms">
			<h3 className="mp-title" id="mp-stats">
				Field report
				<small>Every run on Renown's servers</small>
			</h3>

			<ul aria-label="Totals on this map" className="ms-strip">
				<li>
					<b>{formatNumber(runs)}</b>
					<span>Runs fought</span>
				</li>
				{/* Blitz and endless runs have no win ratio (game-data run-stats.ts). */}
				{overall && overall.attempts > 0 ? (
					<li data-tone="win">
						<b>{percent(overall.winRatio)}</b>
						<span>Win ratio, full missions</span>
					</li>
				) : null}
				{totals ? (
					<>
						<li>
							<b>{formatNumber(totals.clears)}</b>
							<span>{totals.clears === 1 ? "Clear" : "Clears"}</span>
						</li>
						<li>
							<b>{formatNumber(totals.wavesCleared)}</b>
							<span>Waves cleared</span>
						</li>
						<li>
							<b>{formatNumber(totals.robotsDestroyed)}</b>
							<span>Robots scrapped</span>
						</li>
						{totals.tanksDestroyed === null ? null : (
							<li>
								<b>{formatNumber(totals.tanksDestroyed)}</b>
								<span>Tanks busted</span>
							</li>
						)}
						<li>
							<b>{formatNumber(totals.uniqueMercs)}</b>
							<span>
								{totals.uniqueMercs === 1 ? "Merc" : "Mercs"} deployed
							</span>
						</li>
						{totals.mercSeconds > 0 ? (
							<li>
								<b>{formatHours(totals.mercSeconds)}</b>
								<span>Played, all mercs</span>
							</li>
						) : null}
					</>
				) : null}
				{overall?.averageClearSeconds ? (
					<li>
						<b>{formatDuration(overall.averageClearSeconds)}</b>
						<span>Average clear</span>
					</li>
				) : null}
			</ul>

			{/* The merc's own line, from their first run here (no empty line). */}
			{mine && mine.attempts > 0 ? (
				<p className="ms-mine">
					<span className="ms-mine__tag">Your tour here</span>
					<span>
						<b>{formatNumber(mine.attempts)}</b>{" "}
						{mine.attempts === 1 ? "run" : "runs"},{" "}
						<b>{formatNumber(mine.clears)}</b>{" "}
						{mine.clears === 1 ? "clear" : "clears"},{" "}
						<b>{percent(mine.winRatio)}</b> win ratio
						{mine.bestClearSeconds ? (
							<>
								, best clear <b>{formatDuration(mine.bestClearSeconds)}</b>
							</>
						) : null}
					</span>
				</p>
			) : null}

			{rows.length > 0 ? (
				<div
					className="mp-sheet ms-sheet"
					data-cleared={cleared ? "" : undefined}
				>
					<p aria-hidden="true" className="ms-sheet__head">
						<span>Mission</span>
						<span>Runs</span>
						<span>Win ratio</span>
						{cleared ? (
							<>
								<span>Average clear</span>
								<span>Best clear</span>
							</>
						) : null}
						<span>Robots scrapped</span>
					</p>
					<ol className="ms-ledger">
						{rows.map((row) => {
							const attempts = row.totals?.runs ?? row.line?.attempts ?? 0;
							const ratio = row.line?.winRatio ?? 0;
							return (
								<li className="ms-row" key={row.key}>
									<span className="ms-row__name">
										<b>{row.name}</b>
										{row.totals ? (
											<small>
												{formatNumber(row.totals.wavesCleared)} waves cleared ·{" "}
												{formatNumber(row.totals.uniqueMercs)}{" "}
												{row.totals.uniqueMercs === 1 ? "merc" : "mercs"}
											</small>
										) : null}
									</span>
									<span className="ms-row__cell" data-label="Runs">
										{formatNumber(attempts)}
									</span>
									<span className="ms-row__cell" data-label="Win ratio">
										{row.line ? (
											<>
												<span className="ms-ratio">
													<i style={{ width: percent(ratio) }} />
												</span>
												{percent(ratio)}
											</>
										) : null}
									</span>
									{cleared ? (
										<>
											<span className="ms-row__cell" data-label="Average clear">
												{clearTime(row.line?.averageClearSeconds ?? null)}
											</span>
											<span
												className="ms-row__cell"
												data-best="true"
												data-label="Best clear"
											>
												{clearTime(row.line?.bestClearSeconds ?? null)}
											</span>
										</>
									) : null}
									<span className="ms-row__cell" data-label="Robots scrapped">
										{row.totals
											? formatNumber(row.totals.robotsDestroyed)
											: null}
									</span>
								</li>
							);
						})}
					</ol>
				</div>
			) : null}
		</section>
	);
}
