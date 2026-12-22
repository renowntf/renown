// Community goals: the feed text, voice lines and which goals are on.
// Part of community-goals.ts, which re-exports it.

import type { CommunityGoalCadence } from "./community-goals-counters";
import type {
	CommunityDamageSource,
	CommunityGoalDefinition,
	CommunityVoiceLine,
} from "./community-goals-definition";
import {
	type CommunityObjective,
	formatCommunityNumber,
	hash,
	ms,
} from "./community-goals-plan";
import {
	COUNTERATTACK_NAME,
	CRIT_NAME,
	type CommunityGoalEvent,
	KILLSTREAK_NAME,
	SECOND_WIND_NAME,
	UBER_NAME,
	communityStreakBonus,
} from "./community-goals-state";

// ---------- The feed ----------

function counted(source: CommunityDamageSource, count: number) {
	const noun = count === 1 ? source.unit[0] : source.unit[1];
	return `${source.verb} ${formatCommunityNumber(count)} ${noun}`;
}

function listed(parts: string[]): string {
	if (parts.length <= 1) {
		return parts[0] ?? "";
	}
	return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function capital(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "14:00 UTC", for the game and Discord; the site passes its own, in the
 * reader's time zone. */
function utcClock(at: string): string {
	return `${at.slice(11, 16)} UTC`;
}

/** "double", "triple", "1.5 times". */
function timesWord(multiplier: number): string {
	if (multiplier === 2) {
		return "double";
	}
	if (multiplier === 3) {
		return "triple";
	}
	return `${Math.round(multiplier * 100) / 100} times`;
}

function escortOf(goal: CommunityGoalDefinition, event: CommunityGoalEvent) {
	return (
		goal.phases[event.phase ?? -1]?.escort ??
		goal.phases.find((phase) => phase.escort)?.escort
	);
}

/** One line of the feed, in plain words. */
export function describeCommunityEvent(
	goal: CommunityGoalDefinition,
	event: CommunityGoalEvent,
	objectives: readonly (Pick<
		CommunityObjective,
		"bulletin" | "key" | "kind" | "title"
	> &
		Partial<Pick<CommunityObjective, "healOnMiss">>)[] = [],
	clock: (at: string) => string = utcClock
): string {
	const until = event.until ? clock(event.until) : "the hour is up";
	const boss = goal.boss.name;
	const amount = formatCommunityNumber(event.amount);
	const order = objectives.find((entry) => entry.key === event.objectiveKey);
	const orderTitle = order?.title ?? "an order";
	const uberName = goal.uber?.name ?? UBER_NAME;
	const streakName = goal.killstreak?.name ?? KILLSTREAK_NAME;
	const critName = goal.critHours?.name ?? CRIT_NAME;
	const windName = goal.secondWind?.name ?? SECOND_WIND_NAME;
	switch (event.kind) {
		case "start":
			return `${boss} rolled in with ${formatCommunityNumber(goal.maxHp)} HP.`;
		case "damage": {
			const hits = [...(event.hits ?? [])]
				.flatMap((hit) => {
					const source = goal.sources.find(
						(entry) => entry.id === hit.sourceId
					);
					return source ? [{ hit, source }] : [];
				})
				.sort((a, b) => b.hit.damage - a.hit.damage)
				.slice(0, 2)
				.map(({ hit, source }, index, top) =>
					// "destroyed 76 robots and 2 giants", not "and destroyed".
					index > 0 && top[0]?.source.verb === source.verb
						? counted(source, hit.count).slice(source.verb.length + 1)
						: counted(source, hit.count)
				);
			// Only extras (a Last Stand hit, say) and no source of its own.
			const did = hits.length > 0 ? listed(hits) : "kept up the fight";
			if (event.blocked) {
				return `The community ${did}, but the ${uberName} soaked all ${formatCommunityNumber(event.blocked)} damage.`;
			}
			const weak = event.hits?.find((hit) => hit.sourceId.startsWith("class:"));
			const stand = event.hits?.find((hit) => hit.sourceId === "last-stand");
			const crit = event.hits?.find((hit) => hit.sourceId === "crit-hour");
			const streak = event.hits?.find((hit) => hit.sourceId === "killstreak");
			let line = `The community ${did}: ${amount} damage`;
			if (event.escort) {
				line += ` and ${formatCommunityNumber(event.escort)} into the ${escortOf(goal, event)?.name ?? "escort"}`;
			}
			if (event.plates) {
				line += ` and ${formatCommunityNumber(event.plates)} into the plates`;
			}
			line += ".";
			if (weak) {
				line += ` ${capital(weak.sourceId.slice(6))} weak point: +${formatCommunityNumber(weak.damage)}.`;
			}
			if (event.resisted && event.resistClass) {
				line += ` ${capital(event.resistClass)} resisted: -${formatCommunityNumber(event.resisted)}.`;
			}
			if (stand) {
				line += ` Last Stand: +${formatCommunityNumber(stand.damage)}.`;
			}
			if (crit) {
				line += ` ${critName}: +${formatCommunityNumber(crit.damage)}.`;
			}
			if (streak) {
				line += ` ${streakName}: +${formatCommunityNumber(streak.damage)}.`;
			}
			return line;
		}
		case "killstreak": {
			const hours = event.streak ?? 0;
			const bonus = Math.round(communityStreakBonus(goal, hours) * 100);
			return `${streakName} x${hours}! ${hours} hours in a row on the attack: every hit lands ${bonus}% harder.`;
		}
		case "killstreak-ended":
			return `${streakName} ended at x${event.streak ?? 0}. One quiet hour and the bonus is gone.`;
		case "crit-hours":
			return `${critName}! Every hit deals ${timesWord(goal.critHours?.multiplier ?? 2)} damage until ${until}.`;
		case "uber": {
			const label = goal.uber?.label
				? ` Pop it early: ${goal.uber.label}.`
				: "";
			return `Gray Mann's Medics charged ${boss}: ${uberName}! It shrugs off every hit until ${until}.${label}`;
		}
		case "uber-popped":
			return `The ${uberName} is popped! ${boss} can be hurt again.`;
		case "uber-faded":
			return `The ${uberName} wore off. ${boss} can be hurt again.`;
		case "escort": {
			const guard = escortOf(goal, event);
			if (!guard) {
				return `${boss} called in an escort.`;
			}
			const units = guard.sources.flatMap((id) => {
				const source = goal.sources.find((entry) => entry.id === id);
				return source ? [source.unit[1]] : [];
			});
			const heals =
				guard.healPerHour > 0
					? `, repairing it ${formatCommunityNumber(guard.healPerHour)} HP an hour more while they stand`
					: "";
			return `${boss} called in the ${guard.name}: ${formatCommunityNumber(guard.hp)} HP of healers${heals}. Only ${listed(units)} hurt them.`;
		}
		case "escort-down": {
			const guard = escortOf(goal, event);
			const stops =
				(guard?.healPerHour ?? 0) > 0 ? ", and the extra repairs stop" : "";
			return `The ${guard?.name ?? "escort"} is down! ${amount} damage to ${boss}${stops}.`;
		}
		case "second-wind":
			return `${boss} is not done yet: ${windName}! It repaired ${amount} HP.`;
		case "second-wind-stopped":
			return `${boss} went for its ${windName}, but the plug was already pulled (${orderTitle}). Nothing happened.`;
		case "counterattack": {
			const name = goal.counterattack?.name ?? COUNTERATTACK_NAME;
			const quiet = `a quiet day, ${formatCommunityNumber(event.dayDamage ?? 0)} damage of the ${formatCommunityNumber(goal.counterattack?.minDamage ?? 0)} needed`;
			return event.amount > 0
				? `${name}: ${quiet}. ${boss} repaired ${amount} HP at midnight.`
				: `${name}: ${quiet}. ${boss} was already at full health.`;
		}
		case "component-broken": {
			const part = goal.components?.pool.find(
				(entry) => entry.id === event.componentId
			);
			return `The ${part?.name ?? "exposed component"} broke! ${amount} damage.`;
		}
		case "repair":
			return `${goal.regenName} repaired ${amount} HP.`;
		case "objective-done":
			return order?.kind === "sabotage"
				? `Sabotage stopped: ${orderTitle}.${event.amount > 0 ? ` ${amount} damage.` : ""}`
				: `Order filled: ${orderTitle}. ${amount} damage.`;
		case "objective-missed": {
			if (order?.kind === "sabotage") {
				return event.amount > 0
					? `The sabotage ran its course: ${orderTitle} was not done in time. ${boss} repaired ${amount} HP.`
					: `The sabotage ran its course: ${orderTitle} was not done in time.`;
			}
			const label = goal.penaltyName ? ` ${goal.penaltyName}:` : "";
			if (event.amount <= 0 && order?.healOnMiss === 0) {
				return `Order missed: ${orderTitle}.`;
			}
			return event.amount > 0
				? `Order missed: ${orderTitle}.${label} ${boss} repaired ${amount} HP.`
				: `Order missed: ${orderTitle}. ${boss} was already at full health.`;
		}
		case "phase": {
			const phase = goal.phases[event.phase ?? 0];
			return phase
				? `Phase ${(event.phase ?? 0) + 1}: ${phase.name}. ${phase.line}`
				: `${boss} changed phase.`;
		}
		case "plates-broken": {
			const plates = goal.phases[event.phase ?? 0]?.plates;
			return `The ${plates?.name ?? "plates"} broke. Everything hits full force again.`;
		}
		case "sabotage":
			return `Mann Co. bulletin: ${order?.bulletin ?? orderTitle}`;
		case "vote": {
			const option = goal.vote?.pool.find(
				(entry) => entry.id === event.optionId
			);
			return option
				? `The vote is in: ${option.name}. ${option.line}`
				: "The vote is in.";
		}
		case "defeated":
			return event.overkill
				? `${boss} is down, with ${formatCommunityNumber(event.overkill)} overkill. The community wins.`
				: `${boss} is down. The community wins.`;
		case "escaped":
			return `${boss} got away with ${formatCommunityNumber(event.hp)} HP left.`;
		default:
			return "";
	}
}

/** What the Administrator or Gray Mann says about an event, if anything.
 * The same event always gets the same line. */
export function communityVoiceLine(
	goal: CommunityGoalDefinition,
	event: CommunityGoalEvent
): CommunityVoiceLine | null {
	if (event.kind === "phase") {
		return goal.phases[event.phase ?? 0]?.voice ?? null;
	}
	if (event.kind === "damage") {
		return null;
	}
	const lines = goal.voice?.[event.kind];
	if (!lines || lines.length === 0) {
		return null;
	}
	return (
		lines[hash(`${goal.seed}:${event.kind}:${event.at}`) % lines.length] ?? null
	);
}

// ---------- Which goals are on ----------

/** The season and weekly goals running at `now`, or else the next of each. */
export function communityGoalsAt(
	goals: readonly CommunityGoalDefinition[],
	now: Date | number | string
): {
	season: CommunityGoalDefinition | null;
	weekly: CommunityGoalDefinition | null;
} {
	const at = ms(now);
	const pick = (cadence: CommunityGoalCadence) => {
		const mine = goals
			.filter((goal) => goal.enabled && goal.cadence === cadence)
			.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
		return (
			mine.find(
				(goal) =>
					Date.parse(goal.startsAt) <= at && at < Date.parse(goal.endsAt)
			) ??
			mine.find((goal) => Date.parse(goal.startsAt) > at) ??
			null
		);
	};
	return { season: pick("season"), weekly: pick("weekly") };
}
