"use client";

// The pass sheets: the Season pass (free and premium reward at every level)
// and the Duck pass (rewards bought with ducks from fast clears).

import type { PortalSnapshot } from "@renown/game-data";

import { AuthStrip, Meter } from "./shared";

export type PassDialogKind = "duck" | "season";

export function PassDialog({
	authenticated,
	kind,
	onClose,
	snapshot,
}: {
	authenticated: boolean;
	kind: PassDialogKind;
	onClose: () => void;
	snapshot: PortalSnapshot;
}) {
	const isSeason = kind === "season";
	const progress = snapshot.progression;
	const maxLevel = isSeason
		? progress.seasonPassMaxLevel
		: progress.duckPassMaxLevel;
	let level: number | null = null;
	if (authenticated) {
		level = isSeason ? progress.seasonPassLevel : progress.duckPassLevel;
	}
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
				aria-label={isSeason ? "Season pass" : "Duck pass"}
				aria-modal="true"
				className="rn-paper ps"
				role="dialog"
			>
				<header className="ps__head">
					<div>
						<p className="ps__label">
							{isSeason
								? `${snapshot.season.label} · ${maxLevel} levels`
								: "Paid in ducks from fast clears"}
						</p>
						<h2>{isSeason ? "Season pass" : "Duck pass"}</h2>
						<p>
							{isSeason
								? "The free and the premium reward at every level. All of it is cosmetic."
								: "Clear fast, earn ducks, and trade them for these rewards."}
						</p>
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
				{isSeason ? (
					<ol aria-label="Season pass rewards" className="ps__rows">
						<li className="ps__cols">
							<span>Level</span>
							<span>Free</span>
							<span>Premium</span>
						</li>
						{snapshot.seasonPassRewards.map((reward) => (
							<li className={rowClass(reward.level)} key={reward.level}>
								<b>{reward.level}</b>
								<span>
									{reward.free.label}
									<small>{reward.free.kind}</small>
								</span>
								<span>
									{reward.premium.label}
									<small>{reward.premium.kind}</small>
								</span>
							</li>
						))}
					</ol>
				) : (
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
				)}
			</section>
		</div>
	);
}
