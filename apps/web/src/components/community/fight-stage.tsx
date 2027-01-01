// The fight itself, the top of the community page: the boss on its stage, its
// name, its phase, its one health bar and the time left. Once the fight is
// over the clock and the phase go, and a stamp says how it ended.

import type { CommunityGoalState } from "@renown/game-data";
import Image from "next/image";
import { Fragment, type ReactNode } from "react";

import { sentenceCase } from "@/lib/sentence-case";

import { FactGlyph } from "../fact-glyph";
import { StringLights } from "../portal/string-lights";
import { BossHits, BossStage } from "./boss-stage";
import { fmt, formatCountdown, liveHp } from "./community-words";
import { fightOver, nameWords, openOrders, orderPhoto } from "./fight-facts";
import type { CommunityGoalEntry } from "./use-community-goals";

/** TF2's own Smissmas menu art. */
const WINTER_SCENE = "/assets/tf2/background-winter.png";

/** Where the boss stands: the season's menu art, else the map of the first
 * open order that has a photo. */
function sceneOf(entry: CommunityGoalEntry, festive: boolean, now: number) {
	if (festive) {
		return WINTER_SCENE;
	}
	for (const order of openOrders(entry, now)) {
		const photo = orderPhoto(order);
		if (photo) {
			return photo;
		}
	}
	return null;
}

function Clock({ entry, now }: { entry: CommunityGoalEntry; now: number }) {
	const start = Date.parse(entry.definition.startsAt);
	const end = Date.parse(entry.definition.endsAt);
	if (fightOver(entry.state) || now >= end) {
		return null;
	}
	return (
		<span className="cf-num cf-clock">
			<FactGlyph name="length" />
			<span>
				{now < start ? (
					`Starts in ${formatCountdown(start - now)}`
				) : (
					<>
						{formatCountdown(end - now)}
						<span className="sr-only"> left</span>
					</>
				)}
			</span>
		</span>
	);
}

/** The one bar: health, the plates over it, a notch where each later phase
 * starts. */
function HealthBar({ entry, now }: { entry: CommunityGoalEntry; now: number }) {
	const { definition, state } = entry;
	const hp = liveHp(entry, now);
	const share = Math.max(0, Math.min(1, hp / state.maxHp));
	const low = share <= (definition.phases.at(-1)?.at ?? 0.25);
	const plates = state.plates && state.plates.hp > 0 ? state.plates : null;
	return (
		// biome-ignore lint/a11y/useSemanticElements: a drawn bar; a native meter element cannot hold its layers
		<div
			aria-label={`${definition.boss.name}: ${fmt(hp)} of ${fmt(state.maxHp)} health`}
			aria-valuemax={state.maxHp}
			aria-valuemin={0}
			aria-valuenow={Math.round(hp)}
			className={`cf-bar ${low ? "is-low" : ""}`}
			role="meter"
		>
			<span className="cf-bar__fill" style={{ width: `${share * 100}%` }} />
			{plates ? (
				<span
					className="cf-bar__plates"
					style={{ width: `${(share * 100 * plates.hp) / plates.max}%` }}
				/>
			) : null}
			{fightOver(state)
				? null
				: definition.phases
						.slice(1)
						.map((phase) => (
							<span
								aria-hidden="true"
								className="cf-bar__mark"
								key={phase.name}
								style={{ left: `${phase.at * 100}%` }}
							/>
						))}
			<span className="cf-num cf-bar__hp">
				{plates
					? `${sentenceCase(plates.name)} ${fmt(plates.hp)}`
					: `${fmt(hp)} / ${fmt(state.maxHp)}`}
			</span>
		</div>
	);
}

function PhaseButton({
	onOpen,
	phases,
	state,
}: {
	onOpen: () => void;
	phases: readonly { name: string }[];
	state: CommunityGoalState;
}) {
	const phase = phases[state.phase];
	if (!phase) {
		return null;
	}
	return (
		<button
			aria-haspopup="dialog"
			className="cf-phase"
			data-sound="item-paper"
			onClick={onOpen}
			type="button"
		>
			<span
				aria-label={`Phase ${state.phase + 1} of ${phases.length}`}
				className="cf-phase__pips"
				role="img"
			>
				{phases.map((item, index) => (
					<i
						className={index <= state.phase ? "is-on" : undefined}
						key={item.name}
					/>
				))}
			</span>
			<b>{phase.name}</b>
		</button>
	);
}

export function FightStage({
	bosses,
	entry,
	festive,
	now,
	onPhases,
}: {
	/** The boss switch, when more than one fight runs. */
	bosses: ReactNode;
	entry: CommunityGoalEntry;
	festive: boolean;
	now: number;
	/** Opens the details on the phases. */
	onPhases: () => void;
}) {
	const { definition, state } = entry;
	const over = fightOver(state);
	const { long, words } = nameWords(definition.boss.name);
	const scene = sceneOf(entry, festive, now);
	return (
		<section
			aria-label={`${definition.boss.name}, the boss`}
			className={`cf-stage ${over ? "is-over" : ""}`}
		>
			{scene ? (
				<Image
					alt=""
					className="cf-stage__scene"
					fill
					loading="eager"
					sizes="(max-width: 1500px) 100vw, 1500px"
					src={scene}
				/>
			) : null}
			{festive ? <StringLights /> : null}
			<BossStage entry={entry} festive={festive} />
			{state.status === "active" ? <BossHits events={state.events} /> : null}
			<div className="cf-stage__top">
				{bosses}
				<Clock entry={entry} now={now} />
			</div>
			<div className="cf-plate">
				{over ? (
					<span
						className={`cf-num cf-stamp ${state.status === "escaped" ? "is-escaped" : ""}`}
					>
						{state.status === "escaped" ? "Got away" : "Defeated"}
					</span>
				) : null}
				<h2 className={`cf-plate__name ${long ? "is-long" : ""}`}>
					{words.map((word, index) => (
						<Fragment key={word}>
							{index > 0 ? " " : null}
							<span>{word}</span>
						</Fragment>
					))}
				</h2>
				{over ? null : (
					<PhaseButton
						onOpen={onPhases}
						phases={definition.phases}
						state={state}
					/>
				)}
				<HealthBar entry={entry} now={now} />
			</div>
		</section>
	);
}
