// TF2's boss health bar for the community goal (Monoculus, Merasmus, the
// MvM Tank): the name over a chunky frame, the fill, a pale chunk for the
// last hit, a notch at every phase mark, and HP numbers on the bar. Mini:
// the bar alone, with its numbers only where it is asked for them.

import type {
	CommunityGoalDefinition,
	CommunityGoalState,
} from "@renown/game-data";
import type { CSSProperties } from "react";
import { sentenceCase } from "@/lib/sentence-case";
import { type BossHat, bossBadges } from "./boss-hat";
import { ShareFill } from "./community-card";

import { fmt } from "./community-words";

const COSMETICS = "/assets/renown/cosmetics";

/**
 * How much of the bar's width, in %, a phase label at mark `index` may take:
 * the distance to the nearest other mark, or twice the distance to the end of
 * the bar. A narrow bar then wraps each label inside its own share instead of
 * running one name into the next.
 */
export function phaseLabelRoom(marks: readonly number[], index: number) {
	const at = marks[index] ?? 0;
	let room = 2 * Math.min(at, 1 - at);
	for (const [other, mark] of marks.entries()) {
		if (other !== index) {
			room = Math.min(room, Math.abs(mark - at));
		}
	}
	return room * 100;
}

/** TF2's boss bar: the name over a chunky frame, the fill, a pale chunk for
 * the last hit, a notch at every phase mark, HP numbers on the bar. */
export function BossBar({
	definition,
	festive,
	hat = null,
	hp,
	mini = false,
	numbers = !mini,
	state,
}: {
	definition: CommunityGoalDefinition;
	festive: boolean;
	/** The season's hat while the boss's model wears it (boss-hat.ts). */
	hat?: BossHat | null;
	hp: number;
	mini?: boolean;
	/** The HP numbers on the bar: always on the full bar, on the mini one
	 * only when asked (the lobby's goal card, goal-poster.tsx). */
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
		<div
			className={`cg-bar ${mini ? "cg-bar--mini" : ""} ${low ? "is-low" : ""}`}
		>
			{mini ? null : (
				<div className="cg-bar__name">
					{bossBadges(definition.boss.badges, hat).map((badge) => (
						// biome-ignore lint/performance/noImgElement: small local item art
						// biome-ignore lint/a11y/noNoninteractiveElementInteractions: onError swaps a missing picture; it is not a user interaction
						<img
							alt=""
							className="cg-bar__badge"
							height={40}
							key={badge}
							onError={(event) => {
								event.currentTarget.hidden = true;
							}}
							src={`${COSMETICS}/${badge}`}
							width={40}
						/>
					))}
					<b>{definition.boss.title}</b>
				</div>
			)}
			{/* biome-ignore lint/a11y/useSemanticElements: a drawn bar track; a native meter element cannot hold its layers */}
			<div
				aria-label={`${definition.boss.name}: ${fmt(hp)} of ${fmt(state.maxHp)} health`}
				aria-valuemax={state.maxHp}
				aria-valuemin={0}
				aria-valuenow={Math.round(hp)}
				className="cg-bar__track"
				role="meter"
			>
				{festive && !mini ? (
					<span aria-hidden="true" className="cg-bar__lights" />
				) : null}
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
			{mini ? null : (
				<ol aria-label="Phases" className="cg-bar__phases">
					{definition.phases.slice(1).map((phase, index, marks) => (
						<li
							className={state.phase > index ? "is-passed" : ""}
							key={phase.name}
							style={
								{
									"--cg-at": `${phase.at * 100}%`,
									"--cg-room": `${phaseLabelRoom(
										marks.map((mark) => mark.at),
										index
									)}%`,
								} as CSSProperties
							}
						>
							<b>{Math.round(phase.at * 100)}%</b>
							<span>{phase.name}</span>
						</li>
					))}
				</ol>
			)}
			{!mini && state.plates ? (
				<div className="cg-plates">
					<span className="cg-plates__label">
						{sentenceCase(state.plates.name)}: {fmt(state.plates.hp)} /{" "}
						{fmt(state.plates.max)}
					</span>
					<ShareFill
						className="cg-plates__track"
						share={state.plates.hp / state.plates.max}
					/>
				</div>
			) : null}
		</div>
	);
}
