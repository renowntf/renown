"use client";

// What the ConTracker (contracker-pda.tsx) prints for the node you pick: a
// contract the way the game's contract sheet lays it out (the objective rows
// with their stars, the points bar, the bonus objective and the pay), or the
// community boss's card with the way into the fight. Also the drawer's tally
// under the contract cards. Styles: styles/rotation/contracker-pda.css.

import { GoalPanel } from "../community/community-goal-card";
import type { CommunityGoalEntry } from "../community/use-community-goals";
import type { ContractRotation, RotationContract } from "../contract-rotation";
import { Pay } from "./contract-rotation-parts";
import { placeOf } from "./contract-rotation-rules";
import { formatNumber, Glyph, progressPercent } from "./shared";

const ART = "/assets/tf2/contracker";

function Star({ done }: { done: boolean }) {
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
function PointsBar({ goal, value }: { goal: number; value: number }) {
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

/** The chosen contract, laid out like the game's contract sheet. */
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
		<section aria-label={contract.title} className="ct-sheet">
			<p className="ct-sheet__kind">
				{weekly ? "Weekly operation" : `Daily order ${dailyIndex + 1}`}
			</p>
			<h3 className="ct-sheet__name">{contract.title}</h3>
			{place ? <p className="ct-sheet__where">{place}</p> : null}
			<p className="ct-band">Objectives</p>
			<ul className="ct-objs">
				<li className="ct-obj">
					<Star done={authenticated && contract.done} />
					<span>
						<small>Primary:</small> {contract.description || contract.title}
					</span>
				</li>
				{weekly && operations.length > 0 ? (
					<li className="ct-obj ct-obj--bonus">
						<Star done={authenticated && bonus.completed} />
						<span>
							<small>Bonus:</small> Finish all {operations.length} weekly
							operations
							{authenticated ? (
								<b>
									{" "}
									{operationsDone}/{operations.length}
								</b>
							) : null}
						</span>
					</li>
				) : null}
			</ul>
			{authenticated ? (
				<PointsBar goal={contract.goal} value={contract.progress} />
			) : (
				<p className="ct-sheet__locked">Sign in to track this</p>
			)}
			{hasPay(contract.reward) ? (
				<div className="ct-sheet__pay">
					<small>Rewards</small>
					<Pay reward={contract.reward} />
				</div>
			) : null}
			{weekly && hasPay(bonus.reward) ? (
				<div className="ct-sheet__pay">
					<small>Bonus</small>
					<Pay reward={bonus.reward} />
				</div>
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
			className="ct-sheet ct-sheet--boss"
		>
			<p className="ct-sheet__kind">Community goal</p>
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
