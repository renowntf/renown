"use client";

// The community fight's weekly vote, on the page only while it takes votes:
// what each side does to our damage and its repairs, and a button to pick
// one. The counts come once the merc has voted; a guest signs in first. The
// rule that won is a boost (fight-boosts.ts).

import { useId, useState } from "react";

import { FactGlyph } from "../fact-glyph";
import { fmt, formatCountdown, times } from "./community-words";
import { DAMAGE_ICON, REPAIR_ICON } from "./fight-boosts";
import { voteOpen } from "./fight-facts";
import { FightSignIn } from "./fight-you";
import type { CommunityGoalEntry } from "./use-community-goals";

export function FightVote({
	authenticated,
	entry,
	now,
	onVote,
}: {
	authenticated: boolean;
	entry: CommunityGoalEntry;
	now: number;
	onVote: (optionId: string) => Promise<boolean>;
}) {
	const titleId = useId();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const { ballot } = entry.state;
	if (!(ballot && voteOpen(entry, now))) {
		return null;
	}
	const mine = entry.me?.vote ?? null;
	const connect = authenticated && entry.needsSteam === true;
	const total = ballot.options.reduce(
		(sum, option) => sum + (ballot.counts[option.id] ?? 0),
		0
	);
	async function cast(optionId: string) {
		setBusy(true);
		setFailed(false);
		setFailed(!(await onVote(optionId)));
		setBusy(false);
	}
	return (
		<section aria-labelledby={titleId} className="cf-vote">
			<div className="cf-vote__head">
				<h2 className="cf-title" id={titleId}>
					Pick this week's rule
				</h2>
				<p>
					<FactGlyph name="length" />
					{formatCountdown(Date.parse(ballot.closesAt) - now)}
					<span className="sr-only"> left</span>
				</p>
			</div>
			<ul className="cf-vote__sides">
				{ballot.options.map((option) => {
					const count = ballot.counts[option.id] ?? 0;
					const picked = mine === option.id;
					return (
						<li className="cf-side" key={option.id}>
							<h3>{option.name}</h3>
							<dl>
								<div>
									{/* biome-ignore lint/performance/noImgElement: local icon */}
									<img alt="" height={88} src={DAMAGE_ICON} width={88} />
									<dt>our damage</dt>
									<dd className="cf-num">{times(option.damageMultiplier)}</dd>
								</div>
								<div>
									{/* biome-ignore lint/performance/noImgElement: local icon */}
									<img alt="" height={88} src={REPAIR_ICON} width={88} />
									<dt>its repairs</dt>
									<dd className="cf-num">{times(option.regenMultiplier)}</dd>
								</div>
							</dl>
							{mine === null ? null : (
								<div className="cf-side__count">
									<div
										aria-hidden="true"
										className={`cf-order__bar ${count > 0 ? "" : "is-empty"}`}
									>
										<i
											style={{
												width: `${(count / Math.max(1, total)) * 100}%`,
											}}
										/>
									</div>
									<p className="cf-order__facts">
										{fmt(count)} {count === 1 ? "vote" : "votes"}
									</p>
								</div>
							)}
							{entry.me ? (
								<button
									aria-label={
										picked
											? `Your vote: ${option.name}`
											: `Vote for ${option.name}`
									}
									className="rn-btn rn-btn--go rn-btn--xl"
									data-sound="item-paper"
									disabled={busy || picked}
									onClick={() => cast(option.id)}
									type="button"
								>
									{picked ? "Your vote" : "Vote"}
								</button>
							) : null}
						</li>
					);
				})}
			</ul>
			{entry.me || (authenticated && !connect) ? null : (
				<FightSignIn connect={connect} />
			)}
			{failed ? (
				<p className="cf-vote__bad" role="alert">
					Vote not saved. Try again.
				</p>
			) : null}
		</section>
	);
}
