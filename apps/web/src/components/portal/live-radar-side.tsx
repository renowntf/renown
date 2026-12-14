// The column beside the live radar's map (live-board-radar.tsx): the key,
// a row per merc with the face they wear on the map and their health, then
// what the other markers stand for. A row picks its merc, as a click on the
// marker does.

import type { CSSProperties } from "react";

import type { RadarExtras, RadarMarker } from "./live-radar-markers";
import { HealthBar, MercFace } from "./live-radar-pin";

function KeyRow({
	bomb,
	marker,
	onPick,
	picked,
}: {
	bomb: boolean;
	marker: RadarMarker;
	onPick: (id: string) => void;
	picked: boolean;
}) {
	return (
		<li>
			<button
				aria-pressed={picked}
				className={`${marker.isYou ? "is-you" : ""} ${marker.alive ? "" : "is-down"} ${picked ? "is-picked" : ""}`}
				data-testid="radar-key-row"
				onClick={() => onPick(marker.id)}
				type="button"
			>
				<MercFace marker={marker} />
				<span className="lv-radar__name">
					<span>
						{marker.label}
						{marker.isYou ? <small>You</small> : null}
					</span>
					{marker.health && marker.alive ? (
						<HealthBar health={marker.health} />
					) : null}
				</span>
				{bomb ? <em>Bomb</em> : null}
				{marker.alive ? null : <em>Down</em>}
			</button>
		</li>
	);
}

function Legend({ extras }: { extras: RadarExtras }) {
	if (!(extras.robots.length > 0 || extras.tanks.length > 0 || extras.hatch)) {
		return null;
	}
	return (
		<ul aria-label="On the map" className="lv-radar__legend">
			{extras.robots.length > 0 ? (
				<li>
					<i className="lv-bot" />
					Robot
				</li>
			) : null}
			{extras.robots.some((robot) => robot.giant) ? (
				<li>
					<i className="lv-bot is-giant" />
					Giant
				</li>
			) : null}
			{extras.tanks.length > 0 ? (
				<li>
					<i className="lv-tank" style={{ "--lv-hp": 1 } as CSSProperties} />
					Tank and its health
				</li>
			) : null}
			{extras.bomb || extras.bombCarried ? (
				<li>
					<i className="lv-bomb" />
					{extras.bombCarried ? "Bomb carrier" : "Bomb"}
				</li>
			) : null}
			{extras.hatch ? (
				<li>
					<i className="lv-hatch" />
					Hatch
				</li>
			) : null}
		</ul>
	);
}

export function RadarSide({
	carrier,
	extras,
	markers,
	onPick,
	pickedId,
}: {
	/** The game's user ID of whoever carries the bomb. */
	carrier: string | null;
	extras: RadarExtras | null;
	markers: readonly RadarMarker[];
	onPick: (id: string) => void;
	/** The merc whose card is open. */
	pickedId: string | null;
}) {
	return (
		<div className="lv-radar__side">
			<ol aria-label="Who is where" className="lv-radar__key">
				{markers.map((marker) => (
					<KeyRow
						bomb={carrier === marker.id}
						key={marker.id}
						marker={marker}
						onPick={onPick}
						picked={pickedId === marker.id}
					/>
				))}
			</ol>
			<p className="lv-radar__hint">
				Pick anyone on the map to see how they fare.
			</p>
			{extras ? <Legend extras={extras} /> : null}
		</div>
	);
}
