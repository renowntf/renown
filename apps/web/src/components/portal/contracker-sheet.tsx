"use client";

// What the ConTracker (contracker-pda.tsx) opens for the node you pick: a
// contract as the game's contract card (the title bar, the dark bands with
// their names on the right, the objective rows with their stars, the points
// bar, and the rewards in their box), or the community boss's card with the
// way into the fight. Also the drawer's tally under the contract cards.
// Styles: styles/rotation/contracker-sheet.css.

import type { CSSProperties } from "react";

import { GoalPanel } from "../community/community-goal-card";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import type { ContractRotation, RotationContract } from "../contract-rotation";
import { contractIcon } from "./contracker-map";
import { classes } from "./contracker-screen";
import { Pay } from "./contract-rotation-parts";
import { placeOf } from "./contract-rotation-rules";
import { formatNumber, Glyph, progressPercent } from "./shared";

const ART = "/assets/tf2/contracker";

export function Star({ done }: { done: boolean }) {
	return (
		// biome-ignore lint/performance/noImgElement: the game's own star art
		<img
			alt={done ? "Complete" : "Not complete"}
			className="ct-star"
			height={22}
			src={`${ART}/${done ? "star-on" : "star-off"}.webp`}
			width={22}
		/>
	);
}

/** The points bar, as the contract sheet draws it: the fill, the count
 * written across it. */
export function PointsBar({ goal, value }: { goal: number; value: number }) {
	const percent = progressPercent(value, goal);
	return (
		<span
			aria-label={`${formatNumber(value)} of ${formatNumber(goal)}`}
			aria-valuemax={goal}
			aria-valuemin={0}
			aria-valuenow={value}
			className="ct-points"
			role="progressbar"
		>
			<i style={{ width: `${percent}%` }} />
			<b>
				{formatNumber(value)}/{formatNumber(goal)}
			</b>
		</span>
	);
}

function hasPay(reward: RotationContract["reward"]): boolean {
	return reward.xp > 0 || reward.bars > 0;
}

/** The card's state, as the game colours it: grey while nobody tracks it,
 * orange while it counts for the signed-in merc, green once it is done. */
function cardState(authenticated: boolean, done: boolean): string | false {
	if (!authenticated) {
		return false;
	}
	return done ? "is-done" : "is-live";
}

/** The chosen contract, laid out like the game's contract card. */
export function ContractSheet({
	authenticated,
	contract,
	rotation,
}: {
	authenticated: boolean;
	contract: RotationContract;
	rotation: ContractRotation;
}) {
	const place = placeOf(contract);
	const dailyIndex = rotation.daily.contracts.indexOf(contract);
	const weekly = dailyIndex < 0;
	const operations = rotation.weekly.contracts;
	const operationsDone = operations.filter((entry) => entry.done).length;
	const { bonus } = rotation.weekly;
	return (
		<section
			aria-label={contract.title}
			className={classes("ct-page", cardState(authenticated, contract.done))}
		>
			<p aria-hidden="true" className="ct-page__bar">
				{contract.title}
			</p>
			<p className="ct-band">
				{weekly ? "Weekly operation" : `Daily order ${dailyIndex + 1}`}
			</p>
			<div className="ct-page__head">
				<h3 className="ct-page__name">{contract.title}</h3>
				<i
					aria-hidden="true"
					className="ct-page__glyph"
					style={
						{
							"--ct-icon": `url("${contractIcon(contract.statKey)}")`,
						} as CSSProperties
					}
				/>
				{place ? <p className="ct-page__where">{place}</p> : null}
			</div>
			<p className="ct-band">Objectives</p>
			<ul className="ct-objs">
				<li className="ct-obj">
					<small>Primary:</small>
					<Star done={authenticated && contract.done} />
					<span>{contract.description || contract.title}</span>
				</li>
				<li className="ct-obj ct-obj--bar">
					{authenticated ? (
						<PointsBar goal={contract.goal} value={contract.progress} />
					) : (
						<p className="ct-page__locked">Sign in to track this</p>
					)}
				</li>
				{weekly && operations.length > 0 ? (
					<li className="ct-obj">
						<small>Bonus:</small>
						<Star done={authenticated && bonus.completed} />
						<span>
							{authenticated ? (
								<b>
									{operationsDone}/{operations.length}{" "}
								</b>
							) : null}
							Finish all {operations.length} weekly operations
						</span>
					</li>
				) : null}
			</ul>
			{hasPay(contract.reward) || (weekly && hasPay(bonus.reward)) ? (
				<>
					<p className="ct-band">Rewards</p>
					<div className="ct-page__pay">
						{hasPay(contract.reward) ? <Pay reward={contract.reward} /> : null}
						{weekly && hasPay(bonus.reward) ? (
							<div className="ct-page__bonus">
								<small>Bonus</small>
								<Pay reward={bonus.reward} />
							</div>
						) : null}
					</div>
				</>
			) : null}
		</section>
	);
}

/** The community boss, picked on the map: its card, the way into the fight. */
export function BossSheet({
	entry,
	now,
	onOpen,
}: {
	entry: CommunityGoalEntry;
	now: number;
	onOpen: () => void;
}) {
	return (
		<section
			aria-label={`Community goal: ${entry.definition.boss.name}`}
			className="ct-page ct-page--boss"
		>
			<p className="ct-page__bar">Community goal</p>
			<GoalPanel entry={entry} now={now} onOpen={onOpen} place="board" />
		</section>
	);
}

/** The drawer's footer: the contract stamp and how far along today's orders
 * and this week's operations are. Signed in only; a bar with nothing posted
 * stays off. */
export function ConTrackerTally({
	dailyDone,
	dailyTotal,
	weeklyDone,
	weeklyTotal,
}: {
	dailyDone: number;
	dailyTotal: number;
	weeklyDone: number;
	weeklyTotal: number;
}) {
	if (dailyTotal === 0 && weeklyTotal === 0) {
		return null;
	}
	return (
		<footer className="ct-tally">
			<span aria-hidden="true" className="ct-tally__stamp">
				<Glyph name="star" />
			</span>
			{dailyTotal > 0 ? (
				<p className="ct-tally__row">
					<small>Orders done today</small>
					<PointsBar goal={dailyTotal} value={dailyDone} />
				</p>
			) : null}
			{weeklyTotal > 0 ? (
				<p className="ct-tally__row">
					<small>Operations done this week</small>
					<PointsBar goal={weeklyTotal} value={weeklyDone} />
				</p>
			) : null}
		</footer>
	);
}
