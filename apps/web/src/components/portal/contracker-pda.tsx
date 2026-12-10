"use client";

// The ConTracker: TF2's gold contract PDA, drawn with the game's own frame
// (public/assets/tf2/contracker/pda-gold.png). Its screen lists every posted
// contract with its star and points, and shows the chosen one the way the
// game's contract sheet does: the objective, the points bar, the bonus
// objective when there is one, and the rewards. contracker.tsx places it next
// to the drawer.

import type { ContractRotation, RotationContract } from "../contract-rotation";
import { Pay } from "./contract-rotation-parts";
import { placeOf } from "./contract-rotation-rules";
import { formatNumber, Glyph, progressPercent } from "./shared";

function Star({ done }: { done: boolean }) {
	return (
		<span
			aria-label={done ? "Complete" : "Not complete"}
			className={`ct-star ${done ? "is-on" : ""}`}
			role="img"
		>
			<Glyph name="star" />
		</span>
	);
}

/** The points bar, as the contract sheet draws it: brown fill, the count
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

function Row({
	authenticated,
	contract,
	onPick,
	picked,
}: {
	authenticated: boolean;
	contract: RotationContract;
	onPick: (id: string) => void;
	picked: boolean;
}) {
	return (
		<li>
			<button
				aria-pressed={picked}
				className={`ct-row ${picked ? "is-on" : ""} ${contract.done ? "is-done" : ""}`}
				data-sound="item-paper"
				onClick={() => onPick(contract.id)}
				type="button"
			>
				<Star done={authenticated && contract.done} />
				<span className="ct-row__name">{contract.title}</span>
				{authenticated ? (
					<small className="ct-row__count">
						{formatNumber(contract.progress)}/{formatNumber(contract.goal)}
					</small>
				) : null}
			</button>
		</li>
	);
}

/** The chosen contract, laid out like the game's contract sheet. */
function Sheet({
	authenticated,
	contract,
	rotation,
	weekly,
}: {
	authenticated: boolean;
	contract: RotationContract;
	rotation: ContractRotation;
	weekly: boolean;
}) {
	const place = placeOf(contract);
	const operations = rotation.weekly.contracts;
	const operationsDone = operations.filter((entry) => entry.done).length;
	const bonus = rotation.weekly.bonus;
	return (
		<section aria-label={contract.title} className="ct-sheet">
			<h3 className="ct-sheet__name">{contract.title}</h3>
			{place ? <p className="ct-sheet__where">{place}</p> : null}
			<p className="ct-band">Objectives</p>
			<div className="ct-obj">
				<small>Primary:</small>
				<Star done={authenticated && contract.done} />
				<span>{contract.description || contract.title}</span>
			</div>
			{authenticated ? (
				<PointsBar goal={contract.goal} value={contract.progress} />
			) : (
				<p className="ct-sheet__locked">Sign in to track this</p>
			)}
			{weekly && operations.length > 0 ? (
				<div className="ct-obj ct-obj--bonus">
					<small>Bonus:</small>
					<Star done={authenticated && bonus.completed} />
					<span>
						{authenticated ? `${operationsDone}/${operations.length} ` : ""}
						Finish all {operations.length} weekly operations
					</span>
				</div>
			) : null}
			{contract.reward.xp > 0 || contract.reward.metalScrap > 0 ? (
				<>
					<p className="ct-band">Rewards</p>
					<div className="ct-sheet__pay">
						<Pay reward={contract.reward} />
					</div>
				</>
			) : null}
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

export function ConTrackerPda({
	authenticated,
	onPick,
	picked,
	rotation,
}: {
	authenticated: boolean;
	onPick: (id: string) => void;
	picked: RotationContract | null;
	rotation: ContractRotation;
}) {
	const { daily, weekly } = rotation;
	const isWeekly =
		picked !== null &&
		weekly.contracts.some((contract) => contract.id === picked.id);
	return (
		<aside aria-label="ConTracker" className="ct-pda">
			<div className="ct-screen">
				<p className="ct-band ct-band--top">Contracts</p>
				<div className="ct-list">
					{daily.contracts.length > 0 ? (
						<>
							<p className="ct-group">Daily orders</p>
							<ul>
								{daily.contracts.map((contract) => (
									<Row
										authenticated={authenticated}
										contract={contract}
										key={contract.id}
										onPick={onPick}
										picked={contract.id === picked?.id}
									/>
								))}
							</ul>
						</>
					) : null}
					{weekly.contracts.length > 0 ? (
						<>
							<p className="ct-group">Weekly operations</p>
							<ul>
								{weekly.contracts.map((contract) => (
									<Row
										authenticated={authenticated}
										contract={contract}
										key={contract.id}
										onPick={onPick}
										picked={contract.id === picked?.id}
									/>
								))}
							</ul>
						</>
					) : null}
				</div>
				{picked ? (
					<Sheet
						authenticated={authenticated}
						contract={picked}
						rotation={rotation}
						weekly={isWeekly}
					/>
				) : null}
			</div>
		</aside>
	);
}
