// This week's orders of the community goal, and what missing them costs:
// each order's progress, time left, and the damage or repairs at stake.

import type {
	CommunityGoalDefinition,
	CommunityObjectiveState,
	CommunityPhase,
} from "@renown/game-data";
import { communityMissionName } from "@renown/game-data";

import { CommunityCard } from "./community-card";
import { fmt, formatCountdown, times } from "./community-words";

function OrderCard({
	definition,
	now,
	order,
	phase,
}: {
	definition: CommunityGoalDefinition;
	now: number;
	order: CommunityObjectiveState;
	phase: CommunityPhase | undefined;
}) {
	const progress = Math.min(order.progress, order.goal);
	const share = progress / Math.max(1, order.goal);
	const sabotage = order.kind === "sabotage";
	const penalty = Math.round(
		order.healOnMiss * (phase?.penaltyMultiplier ?? 1)
	);
	const STAMPS: Record<string, string> = {
		done: sabotage ? "Stopped" : "Filled",
		missed: sabotage ? "Ran its course" : "Missed",
		void: "Called off",
	};
	return (
		<li
			className={`cg-order is-${order.status} ${sabotage ? "is-sabotage" : ""}`}
		>
			{sabotage ? (
				<p className="cg-order__bulletin">
					<b>Mann Co. bulletin</b>
					{order.bulletin}
				</p>
			) : null}
			<div className="cg-order__head">
				<h4>{order.title}</h4>
				{order.status === "open" ? (
					<span className="cg-order__due">
						{formatCountdown(Date.parse(order.dueAt) - now)} left
					</span>
				) : (
					<span className="cg-order__stamp">{STAMPS[order.status] ?? ""}</span>
				)}
			</div>
			{/* biome-ignore lint/a11y/useSemanticElements: a drawn bar track; a native meter element cannot hold its layers */}
			<div
				aria-label={`${fmt(progress)} of ${fmt(order.goal)}`}
				aria-valuemax={order.goal}
				aria-valuemin={0}
				aria-valuenow={progress}
				className="cg-order__track"
				role="meter"
			>
				<i style={{ width: `${share * 100}%` }} />
			</div>
			<p className="cg-order__count">
				{fmt(progress)} / {fmt(order.goal)}
				{order.missionId ? (
					<span> on {communityMissionName(order.missionId)}</span>
				) : null}
			</p>
			<dl className="cg-order__stakes">
				{order.damageOnDone > 0 ? (
					<div className="is-good">
						<dt>{sabotage ? "Stop it" : "Fill it"}</dt>
						<dd>{fmt(order.damageOnDone)} damage</dd>
					</div>
				) : null}
				{sabotage ? (
					<div className="is-bad">
						<dt>Until then</dt>
						<dd>Repairs {times(order.regenMultiplier ?? 1)}</dd>
					</div>
				) : penalty > 0 ? (
					<div className="is-bad">
						<dt>Miss it</dt>
						<dd>
							{definition.penaltyName ? `${definition.penaltyName}: ` : ""}
							{definition.boss.name} repairs {fmt(penalty)} HP
						</dd>
					</div>
				) : null}
			</dl>
		</li>
	);
}

/** The orders card: this week's, then the earlier ones folded away. */
export function Orders({
	definition,
	earlier,
	now,
	phase,
	thisWeek,
}: {
	definition: CommunityGoalDefinition;
	earlier: readonly CommunityObjectiveState[];
	now: number;
	phase: CommunityPhase | undefined;
	thisWeek: readonly CommunityObjectiveState[];
}) {
	const card = (order: CommunityObjectiveState) => (
		<OrderCard
			definition={definition}
			key={order.key}
			now={now}
			order={order}
			phase={phase}
		/>
	);
	return (
		<CommunityCard
			className="cg-orders"
			id="cg-orders"
			title="This week's orders"
		>
			{thisWeek.length === 0 ? (
				<p className="cg-note">Orders go out when the fight starts.</p>
			) : (
				<ul className="cg-orders__list">{thisWeek.map(card)}</ul>
			)}
			{earlier.length > 0 ? (
				<details className="cg-earlier motion-details">
					<summary>Earlier orders ({earlier.length})</summary>
					<ul className="cg-orders__list">{earlier.map(card)}</ul>
				</details>
			) : null}
		</CommunityCard>
	);
}
