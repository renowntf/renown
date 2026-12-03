"use client";

// The debrief's fixed sections: the squad objectives with the completion
// bonus voucher beside them, and the reader's own take at the foot.

import type { DebriefMerc, RunDebrief } from "@renown/game-data";
import { debriefCompletionXp, debriefXpTotal } from "@renown/game-data";
import Link from "next/link";
import type { CSSProperties } from "react";

import type { Step } from "./run-debrief-reveal";
import { formatNumber, Glyph } from "./shared";

/** The squad objectives, stamped one by one, and the completion bonus. */
export function DebriefBonus({
	debrief,
	difficulty,
	isShown,
}: {
	debrief: RunDebrief;
	difficulty: string | null | undefined;
	isShown: (step: Step) => boolean;
}) {
	const completionXp = debriefCompletionXp(debrief);
	return (
		<div className="db-bonus">
			<section aria-labelledby="db-goals" className="db-goals">
				<div className="db-title">
					<h2 id="db-goals">Squad objectives</h2>
				</div>
				<ol>
					{debrief.goals.map((goal, index) => (
						<li
							className="db-goal"
							data-met={goal.met}
							data-shown={isShown({ goal: index, kind: "goal" })}
							key={goal.id}
						>
							<span aria-hidden="true" className="db-goal__mark">
								<Glyph name={goal.met ? "check" : "lock"} />
							</span>
							<span className="db-goal__words">
								<b>{goal.label}</b>
								<small>{goal.detail}</small>
								{goal.score ? <em>{goal.score}</em> : null}
							</span>
							<span className="db-goal__stamp">
								{goal.met ? "+1 roll" : "Missed"}
							</span>
						</li>
					))}
				</ol>
			</section>

			{debrief.completion ? (
				<section
					aria-label="Completion bonus"
					className="db-voucher"
					data-shown={isShown({ kind: "completion" })}
				>
					<p className="db-voucher__kicker">Completion bonus</p>
					<p className="db-voucher__what">
						{difficulty ?? "Mission"} clear, every merc
					</p>
					<p className="db-voucher__sum">
						<span>{formatNumber(debrief.completion.baseXp)} XP</span>
						{debrief.completion.multiplier > 1 ? (
							<span className="db-voucher__times">
								x{debrief.completion.multiplier}
							</span>
						) : null}
					</p>
					<p className="db-voucher__total">
						<b>{formatNumber(completionXp)}</b> XP
					</p>
					{debrief.firstClear ? (
						<span className="rn-stamp db-voucher__first">First clear</span>
					) : null}
					<span aria-hidden="true" className="db-voucher__punch" />
				</section>
			) : (
				<section aria-label="Completion bonus" className="db-voucher is-void">
					<p className="db-voucher__kicker">Completion bonus</p>
					<p className="db-voucher__what">Paid only on a clear</p>
				</section>
			)}
		</div>
	);
}

/** The reader's XP by source, the season pass level it moved, and the way
 * out to the backpack or back to Play. */
export function YourTake({
	debrief,
	reader,
	shown,
}: {
	debrief: RunDebrief;
	reader: DebriefMerc;
	shown: boolean;
}) {
	const lines = [
		["Credits picked up", reader.xp.credits],
		["Stars", reader.xp.stars],
		["Completion bonus", reader.xp.completion],
		["Contracts finished", reader.xp.contracts],
		["Haul banked", reader.xp.haul],
	] as const;
	const pass = debrief.pass;
	const levelled = pass ? pass.after.level > pass.before.level : false;
	const fill = (level: { xp: number; xpForLevel: number }) =>
		({
			"--fill": `${Math.round((level.xp / level.xpForLevel) * 100)}%`,
		}) as CSSProperties;
	return (
		<footer className="db-you" data-shown={shown}>
			<div className="db-you__sum">
				<p className="rn-eyebrow">Your take</p>
				<dl>
					{lines
						.filter(([, value]) => value > 0)
						.map(([label, value]) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>{formatNumber(value)} XP</dd>
							</div>
						))}
					<div className="is-total">
						<dt>In all</dt>
						<dd>{formatNumber(debriefXpTotal(reader))} XP</dd>
					</div>
				</dl>
			</div>
			{pass ? (
				<div className="db-you__pass">
					<p className="db-you__level">
						Season pass <b>Lv {shown ? pass.after.level : pass.before.level}</b>
						{levelled ? (
							<span className="rn-stamp db-you__up">Level up</span>
						) : null}
					</p>
					<span
						aria-label={`Level ${pass.after.level}, ${formatNumber(pass.after.xp)} of ${formatNumber(pass.after.xpForLevel)} XP`}
						className="rn-xp db-you__meter"
						data-levelled={levelled}
						role="img"
						style={fill(shown ? pass.after : pass.before)}
					>
						<i />
					</span>
					<small>
						{formatNumber(pass.after.xpForLevel - pass.after.xp)} XP to level{" "}
						{pass.after.level + 1}
					</small>
				</div>
			) : null}
			<nav className="db-you__go">
				<Link className="rn-btn" data-sound="panel-open" href="/items">
					Open your backpack
				</Link>
				<Link className="rn-btn rn-btn--go" data-sound="panel-open" href="/">
					Back to Play
				</Link>
			</nav>
		</footer>
	);
}
