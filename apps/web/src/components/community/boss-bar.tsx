// A boss's health in small, for the community goal's card, its poster in the
// lobby and the deploy sheet: a framed bar with the fill, a pale chunk for
// the last hit, a notch at every phase mark, and the numbers on it only where
// it is asked for them. The fight's own page draws its bar itself
// (fight-stage.tsx).

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
} from "@renown/game-data";

import { fmt } from "./community-words";

export function BossBar({
	definition,
	hp,
	numbers = false,
	state,
}: {
	definition: CommunityGoalDefinition;
	hp: number;
	/** The HP numbers on the bar (the lobby's poster, goal-poster.tsx). */
	numbers?: boolean;
	state: CommunityGoalState;
}) {
	const share = Math.max(0, Math.min(1, hp / state.maxHp));
	const lastHit = state.events.find((event) => event.kind === "damage");
	const recent =
		lastHit && Date.parse(state.asOf) - Date.parse(lastHit.at) < 3 * 3_600_000;
	const ghost = recent
		? Math.min(1, (hp + (lastHit?.amount ?? 0)) / state.maxHp)
		: share;
	const low = share <= (definition.phases.at(-1)?.at ?? 0.25);
	return (
		<div className={`cg-bar cg-bar--mini ${low ? "is-low" : ""}`}>
			{/* biome-ignore lint/a11y/useSemanticElements: a drawn bar track; a native meter element cannot hold its layers */}
			<div
				aria-label={`${definition.boss.name}: ${fmt(hp)} of ${fmt(state.maxHp)} health`}
				aria-valuemax={state.maxHp}
				aria-valuemin={0}
				aria-valuenow={Math.round(hp)}
				className="cg-bar__track"
				role="meter"
			>
				<span className="cg-bar__ghost" style={{ width: `${ghost * 100}%` }} />
				<span className="cg-bar__fill" style={{ width: `${share * 100}%` }} />
				{definition.phases.slice(1).map((phase, index) => (
					<span
						aria-hidden="true"
						className={`cg-bar__notch ${state.phase > index ? "is-passed" : ""}`}
						key={phase.name}
						style={{ left: `${phase.at * 100}%` }}
					/>
				))}
				{numbers ? (
					<span className="cg-bar__hp">
						{fmt(hp)} / {fmt(state.maxHp)}
					</span>
				) : null}
			</div>
		</div>
	);
}
