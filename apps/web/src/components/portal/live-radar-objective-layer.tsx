// The objective on the live radar's map (live-radar-objective.ts): the
// payload cart's track drawn faintly, each checkpoint (or control point, or
// hill) in the colour of the team that holds it, the cart with a ring that
// fills as it goes, and Renown's goals. The cart and the goals are buttons:
// a click opens their card (live-radar-card.tsx). Nothing here shows when
// the report has no objective.

import type { CSSProperties } from "react";

import type {
	RadarCartMarker,
	RadarGoalMarker,
	RadarObjectiveMarks,
} from "./live-radar-objective";
import { cartWords, goalWords } from "./live-radar-objective";

function spotStyle(spot: { left: number; top: number }, extra?: object) {
	return {
		left: `${spot.left}%`,
		top: `${spot.top}%`,
		...extra,
	} as CSSProperties;
}

/** The small picture each objective marker wears. */
export function ObjectiveGlyph({
	kind,
}: {
	kind: "cart" | RadarGoalMarker["kind"];
}) {
	switch (kind) {
		case "cart":
			return (
				<svg aria-hidden="true" viewBox="0 0 20 20">
					<path d="M3 6h14l-2 7H5z" />
					<circle cx="7" cy="16" r="1.6" />
					<circle cx="13" cy="16" r="1.6" />
				</svg>
			);
		case "civilian":
		case "courier":
			return (
				<svg aria-hidden="true" viewBox="0 0 20 20">
					<circle cx="10" cy="6" r="3" />
					<path d="M4 18c0-4 2.7-6.5 6-6.5s6 2.5 6 6.5z" />
				</svg>
			);
		case "drop":
			return (
				<svg aria-hidden="true" viewBox="0 0 20 20">
					<path d="M5 2h2v16H5zM7 3h9l-2.5 3.5L16 10H7z" />
				</svg>
			);
		case "extract":
			return (
				<svg aria-hidden="true" viewBox="0 0 20 20">
					<path d="M10 4c4.4 0 8 1.8 8 4s-3.6 4-8 4-8-1.8-8-4 3.6-4 8-4zm0 2.2c-3 0-5.2 1-5.2 1.8S7 9.8 10 9.8s5.2-1 5.2-1.8S13 6.2 10 6.2zM4 13h12l-1.5 4h-9z" />
				</svg>
			);
		default:
			return (
				<svg aria-hidden="true" viewBox="0 0 20 20">
					<circle cx="10" cy="10" r="4" />
				</svg>
			);
	}
}

function CartButton({
	cart,
	onPick,
	picked,
}: {
	cart: RadarCartMarker;
	onPick: () => void;
	picked: boolean;
}) {
	const words = cartWords(cart);
	return (
		<button
			aria-label={words}
			aria-pressed={picked}
			className={`lv-cart ${cart.pushers ? "is-pushed" : ""} ${picked ? "is-picked" : ""}`}
			data-testid="radar-cart"
			onClick={onPick}
			style={spotStyle(cart, { "--lv-go": cart.progress })}
			title={words}
			type="button"
		>
			<ObjectiveGlyph kind="cart" />
		</button>
	);
}

function GoalButton({
	goal,
	onPick,
	picked,
}: {
	goal: RadarGoalMarker;
	onPick: () => void;
	picked: boolean;
}) {
	const words = goalWords(goal);
	return (
		<button
			aria-label={words}
			aria-pressed={picked}
			className={`lv-goal is-${goal.kind} ${goal.down ? "is-down" : ""} ${picked ? "is-picked" : ""}`}
			data-testid="radar-goal"
			onClick={onPick}
			style={spotStyle(
				goal,
				goal.progress === null ? undefined : { "--lv-go": goal.progress }
			)}
			title={words}
			type="button"
		>
			{goal.label ? <b>{goal.label}</b> : <ObjectiveGlyph kind={goal.kind} />}
		</button>
	);
}

export function RadarObjectiveLayer({
	marks,
	onPick,
	picked,
}: {
	marks: RadarObjectiveMarks;
	onPick: (kind: "cart" | "goal", id: string) => void;
	picked: (kind: "cart" | "goal", id: string) => boolean;
}) {
	return (
		<>
			{marks.track ? (
				<svg
					aria-hidden="true"
					className="lv-track"
					data-testid="radar-track"
					preserveAspectRatio="none"
					viewBox="0 0 100 100"
				>
					<polyline points={marks.track} />
				</svg>
			) : null}
			{marks.points.map((point) => (
				<span
					aria-label={point.label}
					className={`lv-point is-${point.owner ?? "none"}`}
					data-testid="radar-point"
					key={point.index}
					role="img"
					style={spotStyle(point)}
					title={point.label}
				>
					{point.index + 1}
				</span>
			))}
			{marks.goals.map((goal) => (
				<GoalButton
					goal={goal}
					key={goal.id}
					onPick={() => onPick("goal", goal.id)}
					picked={picked("goal", goal.id)}
				/>
			))}
			{marks.cart ? (
				<CartButton
					cart={marks.cart}
					onPick={() => onPick("cart", "cart")}
					picked={picked("cart", "cart")}
				/>
			) : null}
		</>
	);
}
