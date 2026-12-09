import type { CSSProperties } from "react";

import { stopMission } from "./aot-facts-more";

// A stop's mission, as a ticket stub under its text: the mission's name and
// difficulty, its waves, and a bar for every wave with how many robots it
// sends. The numbers are read from the mission file in @renown/game-data.

const NUMBER = new Intl.NumberFormat("en-US");

export function AotMission({ stopId }: { stopId: string }) {
	const mission = stopMission(stopId);
	if (!mission || mission.waves.length === 0) {
		return null;
	}
	const most = Math.max(...mission.waves.map((wave) => wave.robots));
	const titleId = `mission-${stopId}`;
	return (
		<section aria-labelledby={titleId} className="aot-mission">
			<div className="aot-mission__head">
				<p className="aot-mission__kicker">Tonight's mission</p>
				<h4 className="aot-mission__name" id={titleId}>
					{mission.route.label}
				</h4>
				<p className="aot-mission__meta">
					<span data-tier={mission.difficulty}>{mission.difficulty}</span>
					<span>{mission.waves.length} waves</span>
					<span>{NUMBER.format(mission.robots)} robots</span>
				</p>
			</div>
			<ol aria-label="Robots per wave" className="aot-mission__waves">
				{mission.waves.map((wave, index) => (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: waves are in order
						key={index}
						style={{ "--h": wave.robots / most } as CSSProperties}
					>
						<span aria-hidden className="aot-mission__count">
							{wave.robots}
						</span>
						<span aria-hidden className="aot-mission__bar" />
						<span className="aot-mission__wave">
							<span className="aot-sr">Wave </span>
							{index + 1}
							<span className="aot-sr">
								: {wave.robots} {wave.robots === 1 ? "robot" : "robots"}
							</span>
						</span>
					</li>
				))}
			</ol>
			<p className="aot-mission__note">{mission.route.objective}.</p>
		</section>
	);
}
