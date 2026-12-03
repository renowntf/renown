"use client";

// A map's field report on its records page: what every run on Renown's
// servers adds up to there (runs, clears, waves, robots, mercs), each
// mission's win ratio and clear times, and the signed-in merc's own tour of
// the map. The numbers come from the run stats API (use-run-stats.ts); an API
// without them leaves the section out.

import type { CompetitiveLine, MissionTotals } from "@renown/game-data";

import "../../styles/map-stats.css";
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

function clearTime(value: number | null): string {
	return value === null ? "None yet" : formatDuration(value);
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
	if (stats.status === "loading" || !(stats.totals || stats.competitive)) {
		return null;
	}
	const totals = stats.totals?.map ?? null;
	const overall = stats.competitive?.overall ?? null;
	const rows = missionRows(
		missions,
		stats.competitive?.missions ?? [],
		stats.totals?.missions ?? []
	);
	const mine = steamId
		? (stats.mine?.maps.find((line) => line.key === mapId) ?? null)
		: undefined;
	const runs = totals?.runs ?? overall?.attempts ?? 0;

	return (
		<section aria-labelledby="mp-stats" className="mp-section ms">
			<h3 className="mp-title" id="mp-stats">
				Field report
				<small>Every run on Renown's servers</small>
			</h3>

			{runs === 0 ? (
				<p className="ms-empty">
					No runs logged here yet. The robots are waiting, and so is the first
					squad's name in the books.
				</p>
			) : (
				<>
					<ul aria-label="Totals on this map" className="ms-strip">
						<li>
							<b>{formatNumber(runs)}</b>
							<span>Runs fought</span>
						</li>
						{overall ? (
							<li data-tone="win">
								<b>{percent(overall.winRatio)}</b>
								<span>Win ratio</span>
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

					{mine !== undefined ? (
						<p
							className="ms-mine"
							data-set={Boolean(mine && mine.attempts > 0)}
						>
							<span className="ms-mine__tag">Your tour here</span>
							{mine && mine.attempts > 0 ? (
								<span>
									<b>{formatNumber(mine.attempts)}</b>{" "}
									{mine.attempts === 1 ? "run" : "runs"},{" "}
									<b>{formatNumber(mine.clears)}</b>{" "}
									{mine.clears === 1 ? "clear" : "clears"},{" "}
									<b>{percent(mine.winRatio)}</b> win ratio
									{mine.bestClearSeconds ? (
										<>
											, best clear{" "}
											<b>{formatDuration(mine.bestClearSeconds)}</b>
										</>
									) : null}
								</span>
							) : (
								<span>
									Not deployed here yet. Grab your gear, the gate will not hold
									itself.
								</span>
							)}
						</p>
					) : null}

					{rows.length > 0 ? (
						<div className="mp-sheet ms-sheet">
							<p aria-hidden="true" className="ms-sheet__head">
								<span>Mission</span>
								<span>Runs</span>
								<span>Win ratio</span>
								<span>Average clear</span>
								<span>Best clear</span>
								<span>Robots scrapped</span>
							</p>
							<ol className="ms-ledger">
								{rows.map((row) => {
									const attempts = row.line?.attempts ?? row.totals?.runs ?? 0;
									const ratio = row.line?.winRatio ?? 0;
									return (
										<li className="ms-row" key={row.key}>
											<span className="ms-row__name">
												<b>{row.name}</b>
												{row.totals ? (
													<small>
														{formatNumber(row.totals.wavesCleared)} waves
														cleared · {formatNumber(row.totals.uniqueMercs)}{" "}
														{row.totals.uniqueMercs === 1 ? "merc" : "mercs"}
													</small>
												) : null}
											</span>
											<span className="ms-row__cell" data-label="Runs">
												{formatNumber(attempts)}
											</span>
											<span className="ms-row__cell" data-label="Win ratio">
												<span className="ms-ratio">
													<i style={{ width: percent(ratio) }} />
												</span>
												{row.line ? percent(ratio) : "None yet"}
											</span>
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
											<span
												className="ms-row__cell"
												data-label="Robots scrapped"
											>
												{row.totals
													? formatNumber(row.totals.robotsDestroyed)
													: "None yet"}
											</span>
										</li>
									);
								})}
							</ol>
						</div>
					) : null}
				</>
			)}
		</section>
	);
}
