"use client";

// Star times on the order sheet: how fast each wave of the mission must be
// cleared for 5, 4, 3 and 2 stars, for a squad of the chosen size. The pars
// come from the mission's popfile (game-data wave-pars.ts), the same numbers
// the game server rates the clear with. Any clear earns at least 1 star.

import type { PlaylistEntry } from "@renown/game-data";
import {
	missionWavePars,
	STAR_XP,
	starTargets,
	WAVE_PAR_TUNING,
} from "@renown/game-data";
import { type ChangeEvent, useCallback, useState } from "react";

import "../../styles/star-times.css";

const STAR_COLUMNS = [5, 4, 3, 2] as const;

function clock(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function Stars({ count }: { count: number }) {
	return (
		<span aria-label={`${count} stars`} className="st-stars" role="img">
			{"★".repeat(count)}
		</span>
	);
}

/** The waves this entry plays: all of them, or from its start wave (Blitz). */
function playedPars(entry: PlaylistEntry, squad: number) {
	if (entry.mode !== "rift" || !entry.popfile) {
		return null;
	}
	const pars = missionWavePars(entry.popfile, squad);
	if (!pars || pars.length === 0) {
		return null;
	}
	const first = Math.min(Math.max(1, entry.startWave), pars.length);
	return pars
		.slice(first - 1)
		.map((par, index) => ({ par, wave: first + index }));
}

export function StarTimes({
	defaultSquad,
	entry,
	maxSquad,
}: {
	/** The party's size, or the playlist's full squad. */
	defaultSquad: number;
	entry: PlaylistEntry;
	/** The most mercs the playlist takes. */
	maxSquad: number;
}) {
	const most = Math.min(
		WAVE_PAR_TUNING.maxSquad,
		Math.max(1, Math.floor(maxSquad))
	);
	const squads = Array.from({ length: most }, (_, index) => index + 1);
	const [squad, setSquad] = useState(() =>
		Math.min(most, Math.max(1, Math.round(defaultSquad)))
	);
	const pickSquad = useCallback(
		(event: ChangeEvent<HTMLInputElement>) =>
			setSquad(Number(event.currentTarget.value)),
		[]
	);
	const waves = playedPars(entry, squad);
	if (!waves) {
		return null;
	}
	const total = waves.reduce((sum, { par }) => sum + par, 0);
	return (
		<details className="st-times motion-details" data-testid="star-times">
			<summary>
				<span className="st-times__title">Star times</span>
				<span className="st-times__hint">
					5 stars in {clock(total)} with {squad} merc{squad === 1 ? "" : "s"}
				</span>
			</summary>
			<fieldset className="st-squad">
				<legend>Squad</legend>
				{squads.map((size) => (
					<label className={size === squad ? "is-on" : ""} key={size}>
						<input
							checked={size === squad}
							name={`st-squad-${entry.id}`}
							onChange={pickSquad}
							type="radio"
							value={size}
						/>
						{size}
					</label>
				))}
			</fieldset>
			<table className="st-table">
				<caption className="sr-only">
					The slowest clear time for each star count, per wave
				</caption>
				<thead>
					<tr>
						<th scope="col">Wave</th>
						{STAR_COLUMNS.map((stars) => (
							<th key={stars} scope="col">
								<Stars count={stars} />
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{waves.map(({ par, wave }) => (
						<tr key={wave}>
							<th scope="row">{wave}</th>
							{starTargets(par).map((seconds, index) => (
								<td key={STAR_COLUMNS[index]}>{clock(seconds)}</td>
							))}
						</tr>
					))}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row">All</th>
						{starTargets(total).map((seconds, index) => (
							<td key={STAR_COLUMNS[index]}>{clock(seconds)}</td>
						))}
					</tr>
				</tfoot>
			</table>
			<p className="st-note">
				Slower than the last column still earns 1 star. Each wave star pays{" "}
				{STAR_XP.wave} XP, each mission star {STAR_XP.run} XP. A wave is timed
				from its start to its last robot; the breaks between waves never count.
			</p>
		</details>
	);
}
