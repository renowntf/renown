"use client";

// The weekly vote of the community goal.

import { useState } from "react";

import { CommunityCard } from "./community-card";
import { fmt, formatCountdown, times } from "./community-words";
import type { CommunityGoalEntry } from "./use-community-goals";

/** The weekly vote: the options with what each does, the counts once the
 * merc has voted (or the vote is over), and a Vote button each. */
export function Ballot({
	entry,
	onVote,
	now,
}: {
	entry: CommunityGoalEntry;
	now: number;
	onVote: (optionId: string) => Promise<boolean>;
}) {
	const { ballot } = entry.state;
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	if (!ballot || ballot.options.length === 0) {
		return null;
	}
	const total = ballot.options.reduce(
		(sum, option) => sum + (ballot.counts[option.id] ?? 0),
		0
	);
	const mine = entry.me?.vote ?? null;
	const showCounts = !ballot.open || mine !== null;
	return (
		<CommunityCard
			className="cg-ballot"
			id="cg-vote"
			note={
				ballot.open || !ballot.winner ? (
					<p>
						{ballot.open
							? `Voting closes in ${formatCountdown(Date.parse(ballot.closesAt) - now)}.`
							: "Nobody voted this week."}
					</p>
				) : null
			}
			title="The weekly vote"
		>
			<div className="cg-ballot__box">
				<span aria-hidden="true" className="cg-ballot__slot" />
				<ul className="cg-ballot__options">
					{ballot.options.map((option) => {
						const count = ballot.counts[option.id] ?? 0;
						const share = total > 0 ? count / total : 0;
						const won = ballot.winner === option.id;
						return (
							<li
								className={`cg-option ${won ? "is-winner" : ""} ${mine === option.id ? "is-mine" : ""}`}
								key={option.id}
							>
								<b>{option.name}</b>
								<p>{option.line}</p>
								<ul className="cg-option__chips">
									<li
										className={
											option.damageMultiplier >= 1 ? "is-good" : "is-bad"
										}
									>
										Damage {times(option.damageMultiplier)}
									</li>
									<li
										className={
											option.regenMultiplier <= 1 ? "is-good" : "is-bad"
										}
									>
										Repairs {times(option.regenMultiplier)}
									</li>
								</ul>
								{showCounts ? (
									<span className="cg-option__count">
										<i style={{ width: `${share * 100}%` }} />
										<span>
											{fmt(count)} votes{won ? ", in effect" : ""}
										</span>
									</span>
								) : null}
								{ballot.open && entry.me ? (
									<button
										className="rn-btn rn-btn--gold cg-option__vote"
										data-sound="item-paper"
										disabled={busy || mine === option.id}
										onClick={async () => {
											setBusy(true);
											setFailed(!(await onVote(option.id)));
											setBusy(false);
										}}
										type="button"
									>
										{mine === option.id ? "Your vote" : "Vote"}
									</button>
								) : null}
							</li>
						);
					})}
				</ul>
			</div>
			{ballot.open && !entry.me ? (
				<p className="cg-note">Sign in with Steam to cast a vote.</p>
			) : null}
			{failed ? (
				<p className="cg-note is-bad" role="alert">
					That vote did not go through. Try again in a moment.
				</p>
			) : null}
		</CommunityCard>
	);
}
