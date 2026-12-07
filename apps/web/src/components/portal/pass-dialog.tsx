"use client";

// The pass sheets: the Season pass (the battle pass track, season-pass-sheet)
// and the Duck pass (rewards bought with ducks from fast clears).

import type { PortalSnapshot } from "@renown/game-data";

import { SeasonPassSheet } from "./season-pass-sheet";
import { AuthStrip, Meter } from "./shared";

export type PassDialogKind = "duck" | "season";

/** A pass opened at /pass: closing it, by any road, puts the front page's
 *  address back. */
export function leavePassAddress(): void {
	if (window.location.pathname === "/pass") {
		window.history.replaceState(null, "", "/");
	}
}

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
	if (kind === "season") {
		const close = () => {
			leavePassAddress();
			onClose();
		};
		return (
			<div className="ps-back bp-back">
				<button
					aria-label="Close the pass"
					className="ps-back__close"
					onClick={close}
					type="button"
				/>
				<SeasonPassSheet
					authenticated={authenticated}
					onClose={close}
					snapshot={snapshot}
				/>
			</div>
		);
	}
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
