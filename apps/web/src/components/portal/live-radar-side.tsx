// The column beside the live radar's map (live-board-radar.tsx): the team,
// a row per merc with the face they wear on the map, their health and,
// between waves, whether they are ready (live-team.ts). Then what the other
// markers stand for, in the words of the mode that runs: a payload match
// names its cart and checkpoints and never a bomb or hatch. A row picks its
// merc, as a click on the marker does.

import type { LiveMatch } from "@renown/game-data";
import type { CSSProperties } from "react";

import type { RadarExtras } from "./live-radar-markers";
import {
	hasRadarObjective,
	type RadarObjectiveMarks,
	radarGoalName,
} from "./live-radar-objective";
import { ObjectiveGlyph } from "./live-radar-objective-layer";
import { HealthBar, MercFace } from "./live-radar-pin";
import { type TeamRow, teamState } from "./live-team";

function KeyRow({
	bomb,
	carried,
	onPick,
	phase,
	picked,
	row,
}: {
	bomb: boolean;
	carried: string;
	onPick: (id: string) => void;
	phase: LiveMatch["phase"];
	picked: boolean;
	row: TeamRow;
}) {
	const state = teamState(row, phase);
	// Between waves the row says who is ready; the bar still shows health.
	const number = row.health && row.alive && phase !== "setup";
	const look = `lv-team ${row.isYou ? "is-you" : ""} ${row.alive ? "" : "is-down"} ${picked ? "is-picked" : ""}`;
	const line = (
		<>
			<MercFace marker={row} />
			<span className="lv-radar__name">
				<span>
					{row.label}
					{row.isYou ? <small>You</small> : null}
				</span>
				{row.health && row.alive ? <HealthBar health={row.health} /> : null}
			</span>
			{bomb ? <em>{carried}</em> : null}
			{number && row.health ? (
				<b aria-label={`${row.health.now} health`} role="img">
					{row.health.now}
				</b>
			) : null}
			{state ? <em className={`is-${state.kind}`}>{state.label}</em> : null}
		</>
	);
	return (
		<li>
			{row.onMap ? (
				<button
					aria-pressed={picked}
					className={look}
					data-testid="radar-key-row"
					onClick={() => onPick(row.id)}
					type="button"
				>
					{line}
				</button>
			) : (
				<div className={look} data-testid="team-row">
					{line}
				</div>
			)}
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
	onPick,
	phase,
	pickedId,
	rows,
}: {
	/** The game's user ID of whoever carries the bomb. */
	carrier: string | null;
	extras: RadarExtras | null;
	onPick: (id: string) => void;
	phase: LiveMatch["phase"];
	/** The merc whose card is open. */
	pickedId: string | null;
	rows: readonly TeamRow[];
}) {
	return (
		<div className="lv-radar__side">
			<ol aria-label="The team" className="lv-radar__key">
				{rows.map((row) => (
					<KeyRow
						bomb={carrier === row.id}
						carried={extras?.objective.words.carried ?? "Bomb"}
						key={row.id}
						onPick={onPick}
						phase={phase}
						picked={pickedId === row.id}
						row={row}
					/>
				))}
			</ol>
			{extras ? <Legend extras={extras} /> : null}
		</div>
	);
}
