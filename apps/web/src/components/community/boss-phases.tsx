// How the community goal's boss fights: its phases, with the armour,
// repairs, plates, weak points and Last Stand of each.

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
} from "@renown/game-data";
import { sentenceCase } from "@/lib/sentence-case";
import { CommunityCard } from "./community-card";

import { fmt, hitLabel, times } from "./community-words";

export function Phases({
	definition,
	state,
}: {
	definition: CommunityGoalDefinition;
	state: CommunityGoalState;
}) {
	return (
		<CommunityCard
			className="cg-phases"
			id="cg-phases"
			note={
				<p>
					{definition.regenName} repair it by {fmt(definition.regenPerHour)} HP
					an hour.
				</p>
			}
			title="How it fights"
		>
			<ol className="cg-phases__list">
				{definition.phases.map((phase, index) => (
					<li
						className={
							index === state.phase
								? "is-now"
								: index < state.phase
									? "is-passed"
									: ""
						}
						key={phase.name}
					>
						<span className="cg-phases__at">{Math.round(phase.at * 100)}%</span>
						<div>
							<b>
								Phase {index + 1}: {phase.name}
							</b>
							<p>{phase.line}</p>
							<ul className="cg-option__chips">
								{phase.armor < 1 ? (
									<li className="is-bad">
										Takes {Math.round(phase.armor * 100)}% damage
									</li>
								) : null}
								{phase.regenMultiplier === 1 ? null : (
									<li className="is-bad">
										Repairs {times(phase.regenMultiplier)}
									</li>
								)}
								{phase.plates ? (
									<li className="is-bad">
										{sentenceCase(phase.plates.name)}: {fmt(phase.plates.hp)} HP
									</li>
								) : null}
								{Object.entries(phase.weakPoints ?? {}).map(([id, value]) => (
									<li className="is-good" key={id}>
										{hitLabel(definition, id)} {times(value)}
									</li>
								))}
								{phase.lastStand ? (
									<li className="is-good">
										{phase.lastStand.name}: +{fmt(phase.lastStand.bonus)} a
										clear
										{phase.lastStand.finalHours
											? ` in the last ${phase.lastStand.finalHours}h`
											: ""}
									</li>
								) : null}
							</ul>
						</div>
					</li>
				))}
			</ol>
		</CommunityCard>
	);
}
