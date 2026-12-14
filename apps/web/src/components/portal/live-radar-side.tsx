// The column beside the live radar's map (live-board-radar.tsx): the key,
// a row per merc with the face they wear on the map and their health, then
// what the other markers stand for, in the words of the mode that runs: a
// payload match names its cart and checkpoints and never a bomb or hatch. A
// row picks its merc, as a click on the marker does.

import type { CSSProperties } from "react";

import type { RadarExtras, RadarMarker } from "./live-radar-markers";
import {
	hasRadarObjective,
	type RadarObjectiveMarks,
	radarGoalName,
} from "./live-radar-objective";
import { ObjectiveGlyph } from "./live-radar-objective-layer";
import { HealthBar, MercFace } from "./live-radar-pin";

function KeyRow({
	bomb,
	carried,
	marker,
	onPick,
	picked,
}: {
	bomb: boolean;
	carried: string;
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
				{bomb ? <em>{carried}</em> : null}
				{marker.alive ? null : <em>Down</em>}
			</button>
		</li>
	);
}

/** The objective's entries: the cart, each kind of point, each goal. */
function ObjectiveKeys({ marks }: { marks: RadarObjectiveMarks }) {
	const points = [
		...new Map(marks.points.map((point) => [point.label, point])).values(),
	];
	const goals = [...new Set(marks.goals.map((goal) => goal.kind))];
	return (
		<>
			{marks.cart ? (
				<li>
					<i className="lv-cart">
						<ObjectiveGlyph kind="cart" />
					</i>
					Payload cart
				</li>
			) : null}
			{points.map((point) => (
				<li key={point.label}>
					<i className={`lv-point is-${point.owner ?? "none"}`} />
					{point.label}
				</li>
			))}
			{goals.map((kind) => (
				<li key={kind}>
					<i className={`lv-goal is-${kind}`}>
						<ObjectiveGlyph kind={kind} />
					</i>
					{radarGoalName(kind)}
				</li>
			))}
		</>
	);
}

function Legend({ extras }: { extras: RadarExtras }) {
	const { words } = extras.objective;
	if (
		!(
			extras.robots.length > 0 ||
			extras.tanks.length > 0 ||
			extras.hatch ||
			hasRadarObjective(extras.objective)
		)
	) {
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
					{extras.bombCarried ? `${words.carried} carrier` : words.carried}
				</li>
			) : null}
			{extras.hatch ? (
				<li>
					<i className="lv-hatch" />
					{words.drop}
				</li>
			) : null}
			<ObjectiveKeys marks={extras.objective} />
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
						carried={extras?.objective.words.carried ?? "Bomb"}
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
