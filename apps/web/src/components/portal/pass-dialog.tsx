"use client";

// The Duck pass: rewards bought with ducks from fast clears, a sheet over the
// screen. The season pass is a screen of its own, the Pass tab
// (season-pass-sheet.tsx).

import type { PortalSnapshot } from "@renown/game-data";

import { AuthStrip, Meter } from "./shared";

export function DuckPassDialog({
	authenticated,
	onClose,
	snapshot,
}: {
	authenticated: boolean;
	onClose: () => void;
	snapshot: PortalSnapshot;
}) {
	const progress = snapshot.progression;
	const maxLevel = progress.duckPassMaxLevel;
	const level: number | null = authenticated ? progress.duckPassLevel : null;
	function rowClass(rowLevel: number): string {
		if (level === null) {
			return "";
		}
		if (rowLevel === level) {
			return "is-now";
		}
		return rowLevel < level ? "is-earned" : "";
	}
	return (
		<div className="ps-back">
			<button
				aria-label="Close the pass"
				className="ps-back__close"
				onClick={onClose}
				type="button"
			/>
			<section
				aria-label="Duck pass"
				aria-modal="true"
				className="rn-paper ps"
				role="dialog"
			>
				<header className="ps__head">
					<div>
						<p className="ps__label">Paid in ducks from fast clears</p>
						<h2>Duck pass</h2>
					</div>
					<div className="ps__level">
						<span>{authenticated ? "Your level" : "Not signed in"}</span>
						<b>{level === null ? "?" : `${level} of ${maxLevel}`}</b>
						{level === null ? null : (
							<Meter gold max={maxLevel} thin value={level} />
						)}
					</div>
					<button className="rn-btn rn-btn--sm" onClick={onClose} type="button">
						Close
					</button>
				</header>
				{authenticated ? null : <AuthStrip what="track your pass" />}
				<ol aria-label="Duck pass rewards" className="ps__rows ps__rows--duck">
					<li className="ps__cols">
						<span>Level</span>
						<span>Reward</span>
						<span>Ducks</span>
					</li>
					{snapshot.duckPassRewards.map((reward) => (
						<li className={rowClass(reward.level)} key={reward.level}>
							<b>{reward.level}</b>
							<span>{reward.reward}</span>
							<span>{reward.ducksRequired}</span>
						</li>
					))}
				</ol>
			</section>
		</div>
	);
}
