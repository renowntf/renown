// The live board's wave track: a tile per wave with its stars, and the
// robots left in the wave being fought.

import type { LiveMatch } from "@renown/game-data";
import type { CSSProperties } from "react";

import { formatNumber, Glyph } from "./shared";

const MAX_WAVE_TILES = 12;

export function WaveTrack({ match }: { match: LiveMatch }) {
	const { phase, robotsLeft, robotsTotal, wave, waves, waveStars } = match;
	const tiles =
		waves && waves <= MAX_WAVE_TILES
			? Array.from({ length: waves }, (_, index) => index + 1)
			: [];
	const showRobots =
		phase === "wave" &&
		robotsLeft !== null &&
		robotsTotal !== null &&
		robotsTotal > 0;
	const destroyed = showRobots
		? Math.round(((robotsTotal - robotsLeft) / robotsTotal) * 100)
		: 0;
	return (
		<div className="lv-waves">
			{tiles.length > 0 ? (
				<ol aria-label={`Wave ${wave} of ${waves}`} className="lv-waves__row">
					{tiles.map((tile) => {
						const cleared = tile < wave || phase === "won";
						const stars = waveStars[tile - 1];
						let state = "";
						if (cleared) {
							state = "is-clear";
						} else if (tile === wave) {
							state = "is-now";
						}
						return (
							<li className={state} key={tile}>
								<b>{tile}</b>
								{cleared && stars !== undefined ? (
									<span aria-label={`${stars} of 5 stars`} role="img">
										<Glyph name="star" />
										{stars}
									</span>
								) : null}
							</li>
						);
					})}
				</ol>
			) : null}
			{showRobots ? (
				<p className="lv-bots">
					<span
						aria-label={`${destroyed}% of this wave destroyed`}
						aria-valuemax={100}
						aria-valuemin={0}
						aria-valuenow={destroyed}
						role="progressbar"
						style={{ "--fill": `${100 - destroyed}%` } as CSSProperties}
					>
						<i />
					</span>
					<b>{formatNumber(robotsLeft)}</b>
					{robotsLeft === 1 ? "robot left" : "robots left"}
				</p>
			) : null}
			{phase === "setup" ? (
				<p className="lv-bots">
					<span className="rn-tag rn-tag--gold">Between waves</span>
				</p>
			) : null}
		</div>
	);
}
