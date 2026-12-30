// The live board's wave track: a tile per wave with its stars, then the
// robots left in the wave being fought or, between waves, the countdown to
// the next one and who has readied up (live-ready.ts).

import type { LiveMatch } from "@renown/game-data";
import type { CSSProperties } from "react";

import { readyUp, waitingLine, waveCountdown } from "./live-ready";
import { formatDuration, formatNumber, Glyph } from "./shared";

const MAX_WAVE_TILES = 12;

/** Between waves, as TF2's ready panel: the countdown once it runs, and how
 * many of the squad are ready. */
function NextWave({ match, now }: { match: LiveMatch; now: number }) {
	const left = waveCountdown(match, now);
	const squad = readyUp(match);
	if (left === null && squad === null) {
		return (
			<p className="lv-bots">
				<span className="rn-tag rn-tag--gold">Between waves</span>
			</p>
		);
	}
	return (
		<div className="lv-next" data-testid="live-next-wave">
			{left === null ? null : (
				<p>
					<span>Next wave in</span>
					<b role="timer">{formatDuration(left)}</b>
				</p>
			)}
			{squad ? (
				<p>
					<b>
						{squad.ready} of {squad.total}
					</b>
					<span>ready</span>
				</p>
			) : null}
			{squad ? <small>{waitingLine(squad)}</small> : null}
		</div>
	);
}

export function WaveTrack({
	lost = false,
	match,
	now,
}: {
	/** No report for a while: what it last said about the wait is old. */
	lost?: boolean;
	match: LiveMatch;
	now: number;
}) {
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
	const between = phase === "setup" && !lost;
	// Endless survival in a wave: no tiles and no count, so no empty strip.
	if (!(tiles.length > 0 || showRobots || between)) {
		return null;
	}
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
			{between ? <NextWave match={match} now={now} /> : null}
		</div>
	);
}
