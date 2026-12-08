// One community goal on the page: the arena (the boss on its stage under
// its health bar, with the time, health, repairs and phase), then the cards.

import { useCallback, useState } from "react";

import { BossBar } from "./boss-bar";
import { bossLore, goalBossHat } from "./boss-hat";
import { Phases } from "./boss-phases";
import { Stage } from "./boss-stage";
import { Ballot } from "./community-ballot";
import { Feed } from "./community-feed";
import { Orders } from "./community-orders";
import { Rewards, TopMercs } from "./community-rewards";
import { fmt, formatCountdown, liveHp } from "./community-words";
import { DamageReport } from "./damage-report";
import { MyFight } from "./my-fight";
import type { CommunityGoalEntry } from "./use-community-goals";

export function GoalView({
	entry,
	festive,
	now,
	onVote,
}: {
	entry: CommunityGoalEntry;
	festive: boolean;
	now: number;
	onVote: (optionId: string) => Promise<boolean>;
}) {
	const { definition, state } = entry;
	const hp = liveHp(entry, now);
	const phase = definition.phases[state.phase];
	// The season's hat: asked for by the rule, shown by the name and in the
	// lore only while the model wears it. A goal whose model could not put
	// it on (the hat failed to load, or the painted art stands in) is `bare`.
	const wanted = goalBossHat(definition, festive);
	const goalId = definition.id;
	const [bare, setBare] = useState<string | null>(null);
	const onHat = useCallback(
		(worn: boolean) => setBare(worn ? null : goalId),
		[goalId]
	);
	const hat = bare === goalId ? null : wanted;
	const start = Date.parse(definition.startsAt);
	const end = Date.parse(definition.endsAt);
	const thisWeek = state.objectives.filter(
		(order) =>
			order.week === state.week &&
			(order.kind === "order" ||
				order.status === "open" ||
				order.status === "done")
	);
	const earlier = state.objectives.filter((order) => order.week < state.week);
	let timer: string;
	if (state.status === "defeated") {
		timer = "Down";
	} else if (state.status === "escaped" || now >= end) {
		timer = "Over";
	} else if (now < start) {
		timer = `Starts in ${formatCountdown(start - now)}`;
	} else {
		timer = `${formatCountdown(end - now)} left`;
	}
	return (
		<>
			<section
				aria-label={`${definition.boss.name}, the boss`}
				className="cg-arena"
			>
				<Stage entry={entry} festive={festive} hat={wanted} onHat={onHat} />
				<div className="cg-hud">
					<p className="rn-eyebrow cg-hud__eyebrow">
						{definition.name} ·{" "}
						{definition.cadence === "season" ? "Season boss" : "Weekly boss"}
					</p>
					<h2 className="cg-hud__name">{definition.boss.name}</h2>
					<p className="cg-hud__epithet">{definition.boss.epithet}</p>
					<BossBar
						definition={definition}
						festive={festive}
						hat={hat}
						hp={hp}
						state={state}
					/>
					<dl className="cg-hud__facts">
						<div>
							<dt>Time</dt>
							<dd>{timer}</dd>
						</div>
						<div>
							<dt>Health</dt>
							<dd>{((hp / state.maxHp) * 100).toFixed(1)}%</dd>
						</div>
						<div>
							<dt>Repairs</dt>
							<dd>
								{state.status === "active"
									? `+${fmt(state.regenPerHour)} HP/h`
									: "Stopped"}
							</dd>
						</div>
						<div>
							<dt>Phase</dt>
							<dd>
								{state.phase + 1} of {definition.phases.length}
							</dd>
						</div>
					</dl>
					{phase ? (
						<p className="cg-hud__phase">
							<b>{phase.name}.</b> {phase.line}
						</p>
					) : null}
					{state.modifier ? (
						<p className="cg-hud__modifier">
							<b>Vote in effect: {state.modifier.name}.</b>{" "}
							{state.modifier.line}
						</p>
					) : null}
					<p className="cg-hud__flavour">
						{bossLore(definition.boss.flavour, hat)}
					</p>
				</div>
			</section>

			<div className="cg-grid">
				<div className="cg-col">
					<Orders
						definition={definition}
						earlier={earlier}
						now={now}
						phase={phase}
						thisWeek={thisWeek}
					/>
					<Ballot entry={entry} now={now} onVote={onVote} />
					<Feed entry={entry} now={now} />
				</div>
				<div className="cg-col">
					<MyFight entry={entry} />
					<Rewards entry={entry} />
					<TopMercs entry={entry} />
					<Phases definition={definition} state={state} />
					<DamageReport entry={entry} />
				</div>
			</div>
		</>
	);
}
