// What the radar card (live-radar-card.tsx) says of the payload cart and of
// Renown's goals (live-radar-objective.ts): their name, how far along they
// are, who pushes the cart, and the Civilian's health.

import type { RadarPick } from "./live-radar-markers";
import { progressWords } from "./live-radar-objective";
import { HealthBar } from "./live-radar-pin";
import { formatNumber } from "./shared";

type ObjectivePick = Extract<RadarPick, { kind: "cart" | "goal" }>;

interface Chip {
	text: string;
	tone: "gold" | "plain" | "red";
}

/** The card's head for the cart or a goal. */
export function objectiveCardWords(pick: ObjectivePick): {
	chips: Chip[];
	facts: string[];
	name: string;
	team: "blu" | "red";
} {
	if (pick.kind === "cart") {
		const { pushers } = pick.cart;
		return {
			chips: pushers ? [{ text: "Moving", tone: "gold" }] : [],
			facts: ["BLU", "Payload"],
			name: "Payload cart",
			team: "blu",
		};
	}
	const { goal } = pick;
	const facts: Record<typeof goal.kind, string[]> = {
		civilian: ["RED", "Escort"],
		courier: ["RED", "Expedition"],
		drop: ["Escort"],
		extract: ["Extraction", "Open"],
		raid: ["Raid"],
	};
	return {
		chips: goal.down ? [{ text: "Down", tone: "red" }] : [],
		facts: facts[goal.kind],
		name: goal.name,
		team: "red",
	};
}

function ProgressLine({ label, share }: { label: string; share: number }) {
	return (
		<p className="lv-card__hp">
			<span>{label}</span>
			<span aria-hidden="true" className="lv-hp is-go">
				<i style={{ width: progressWords(share) }} />
			</span>
			<strong data-testid="radar-card-progress">{progressWords(share)}</strong>
		</p>
	);
}

/** The card's body for the cart or a goal. */
export function ObjectiveBody({ pick }: { pick: ObjectivePick }) {
	if (pick.kind === "cart") {
		const { cart } = pick;
		return (
			<>
				<ProgressLine label="Track" share={cart.progress} />
				{cart.pushers === null ? null : (
					<dl className="lv-card__stats">
						<div>
							<dt>Pushing</dt>
							<dd>{formatNumber(cart.pushers)}</dd>
						</div>
					</dl>
				)}
			</>
		);
	}
	const { goal } = pick;
	return (
		<>
			{goal.health && !goal.down ? (
				<p className="lv-card__hp">
					<span>Health</span>
					<HealthBar health={goal.health} />
					<strong data-testid="radar-card-health">
						{formatNumber(goal.health.now)}
						<small> / {formatNumber(goal.health.max)}</small>
					</strong>
				</p>
			) : null}
			{goal.progress === null ? null : (
				<ProgressLine
					label={goal.kind === "raid" ? "Taken" : "Escort"}
					share={goal.progress}
				/>
			)}
		</>
	);
}
