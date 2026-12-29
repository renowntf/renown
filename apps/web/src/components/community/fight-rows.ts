// The rows of the fight's details sheet (fight-more.tsx), one list per tab:
// field reports, where the damage came from, the phases, the orders (what
// missing an open one costs, and the ones settled), and the top mercs. A
// tab with no rows is not shown. No markup.

import type { CommunityGoalEvent, CommunityHit } from "@renown/game-data";
import { describeCommunityEvent } from "@renown/game-data";

import { fmt, hitLabel } from "./community-words";
import { CRIT_ICON, localTime, localWhen, REPAIR_ICON } from "./fight-boosts";
import {
	fightLive,
	fightOver,
	medal,
	orderTitle,
	phaseRules,
	STAT_ART,
	sourceName,
} from "./fight-facts";
import type { MoreTab } from "./fight-place";
import { XP_STAR } from "./fight-track";
import type { CommunityGoalEntry } from "./use-community-goals";

export interface FightRow {
	/** The class it is about, shown in place of the icon. */
	classId?: string;
	/** A picture, or a number in its place (`num`). */
	icon?: string;
	id: string;
	mine?: boolean;
	num?: string;
	small?: string;
	title: string;
	tone?: "heal" | "hit";
	value: string;
}

export const MORE_LABEL: Record<MoreTab, string> = {
	damage: "Damage",
	mercs: "Top mercs",
	orders: "Past orders",
	phases: "Phases",
	reports: "Field reports",
};

export const MORE_ICON: Record<MoreTab, string> = {
	damage: medal("heavy-hitter"),
	mercs: medal("boss-breaker"),
	orders: medal("wave-sweep"),
	phases: medal("giant-slayer"),
	reports: "/assets/tf2/duck-journal.png",
};

const HIT_KINDS = new Set([
	"component-broken",
	"damage",
	"escort-down",
	"objective-done",
]);
const HEAL_KINDS = new Set([
	"counterattack",
	"objective-missed",
	"repair",
	"second-wind",
]);

const KIND_ICON: Partial<Record<CommunityGoalEvent["kind"], string>> = {
	counterattack: medal("nest-breaker"),
	"crit-hours": CRIT_ICON,
	defeated: medal("boss-breaker"),
	escaped: medal("rough-day"),
	killstreak: medal("killfeed-regular"),
	"killstreak-ended": medal("killfeed-regular"),
	phase: medal("giant-slayer"),
	"plates-broken": medal("heavy-hitter"),
	repair: REPAIR_ICON,
	start: medal("boss-breaker"),
	uber: medal("field-medic"),
	"uber-faded": medal("field-medic"),
	"uber-popped": medal("field-medic"),
	vote: "/assets/renown/robots/soldier.png",
};

/** A hit report's title: its two biggest sources, "27 robots, 5 giants". */
function hitsTitle(entry: CommunityGoalEntry, hits: readonly CommunityHit[]) {
	const named = hits
		.map((hit) => ({
			hit,
			source: entry.definition.sources.find((item) => item.id === hit.sourceId),
		}))
		.filter((item) => item.source && item.hit.count > 0)
		.toSorted((a, b) => b.hit.damage - a.hit.damage)
		.slice(0, 2);
	const words = named.map(({ hit, source }) => {
		if (!source || source.unit[0] === "time") {
			return source ? STAT_ART[source.stat].name : hit.sourceId;
		}
		const unit = hit.count === 1 ? source.unit[0] : source.unit[1];
		return `${fmt(hit.count)} ${unit}`;
	});
	const top = named[0]?.source;
	return {
		icon: top ? medal(STAT_ART[top.stat].medal) : medal("giant-slayer"),
		title: words.length > 0 ? words.join(", ") : "Hits",
	};
}

function reportRows(entry: CommunityGoalEntry, zone: string): FightRow[] {
	const { definition, state } = entry;
	const said = (event: CommunityGoalEvent) =>
		describeCommunityEvent(definition, event, state.objectives, (at) =>
			localTime(at, zone)
		);
	return state.events.map((event, index) => {
		const order = state.objectives.find(
			(item) => item.key === event.objectiveKey
		);
		let icon = KIND_ICON[event.kind] ?? medal("rough-day");
		let title: string;
		if (event.kind === "damage") {
			({ icon, title } = hitsTitle(entry, event.hits ?? []));
		} else if (event.kind === "repair") {
			title = definition.regenName;
		} else if (event.kind === "counterattack") {
			title =
				state.counterattack?.name ??
				definition.counterattack?.name ??
				said(event);
		} else if (
			order &&
			(event.kind === "objective-done" ||
				event.kind === "objective-missed" ||
				event.kind === "sabotage")
		) {
			icon = medal(STAT_ART[order.stat].medal);
			title = orderTitle(order);
		} else {
			title = said(event);
		}
		const hit = HIT_KINDS.has(event.kind);
		const heal = HEAL_KINDS.has(event.kind);
		let small = localWhen(event.at, zone);
		if (event.kind === "objective-done") {
			small = `Done, ${small}`;
		} else if (event.kind === "objective-missed") {
			small = `Missed, ${small}`;
		}
		return {
			icon,
			id: `${event.at}-${event.kind}-${index}`,
			small,
			title,
			...(hit || heal
				? { tone: hit ? ("hit" as const) : ("heal" as const) }
				: {}),
			value:
				(hit || heal) && event.amount > 0
					? `${hit ? "-" : "+"}${fmt(event.amount)}`
					: "",
		};
	});
}

function damageRows(entry: CommunityGoalEntry): FightRow[] {
	const { definition, state } = entry;
	return Object.entries(state.bySource)
		.filter(([, tally]) => tally.damage > 0)
		.toSorted(([, a], [, b]) => b.damage - a.damage)
		.map(([id, tally]) => {
			const source = definition.sources.find((item) => item.id === id);
			if (source) {
				const art = STAT_ART[source.stat];
				return {
					icon: medal(art.medal),
					id,
					small: `${fmt(tally.count)} ${art.verb}`,
					title: sourceName(definition, id),
					value: fmt(tally.damage),
				};
			}
			if (id.startsWith("class:")) {
				return {
					classId: id.slice(6),
					icon: medal("rough-day"),
					id,
					small: "Weak point",
					title: sourceName(definition, id),
					value: fmt(tally.damage),
				};
			}
			if (id === "killstreak") {
				return {
					icon: medal("killfeed-regular"),
					id,
					title:
						state.killstreak?.name ??
						definition.killstreak?.name ??
						"Killstreak",
					value: fmt(tally.damage),
				};
			}
			if (id === "crit-hour") {
				return {
					icon: CRIT_ICON,
					id,
					title:
						state.critHours?.name ?? definition.critHours?.name ?? "Crit hours",
					value: fmt(tally.damage),
				};
			}
			return {
				icon: medal("heavy-hitter"),
				id,
				title: hitLabel(definition, id),
				value: fmt(tally.damage),
			};
		});
}

function phaseRows(entry: CommunityGoalEntry, now: number): FightRow[] {
	const { definition, state } = entry;
	const over = fightOver(state);
	const rows: FightRow[] = definition.phases.map((phase, index) => {
		const current = index === state.phase && !over;
		const rules = phaseRules(definition, phase);
		return {
			id: phase.name,
			...(current ? { mine: true } : {}),
			num: `${index + 1}`,
			small: current ? `Now. ${rules}` : rules,
			title: phase.name,
			value: `${Math.round(phase.at * 100)}%`,
		};
	});
	const close = definition.rewards.find((reward) => reward.when === "close");
	if (close && fightLive(entry, now)) {
		const share = Math.round((close.closeShare ?? 0) * 100);
		rows.push({
			icon: XP_STAR,
			id: close.id,
			small: `It gets away under ${share}%`,
			title: close.name.split(": ")[0] ?? close.name,
			value: close.xp ? `+${fmt(close.xp)} XP` : "",
		});
	}
	return rows;
}

function orderRows(entry: CommunityGoalEntry, now: number): FightRow[] {
	const { definition, state } = entry;
	const penalty = definition.phases[state.phase]?.penaltyMultiplier ?? 1;
	const due = (at: string) => Date.parse(at);
	const open = fightLive(entry, now)
		? state.objectives
				.filter((order) => order.status === "open" && order.healOnMiss > 0)
				.toSorted((a, b) => due(a.dueAt) - due(b.dueAt))
				.map((order) => ({
					icon: medal(STAT_ART[order.stat].medal),
					id: order.key,
					small: "If missed, it repairs",
					title: orderTitle(order),
					tone: "heal" as const,
					value: `+${fmt(order.healOnMiss * penalty)}`,
				}))
		: [];
	const settled = state.objectives
		.filter((order) => order.status === "done" || order.status === "missed")
		.toSorted((a, b) => due(b.dueAt) - due(a.dueAt))
		.map((order) => ({
			icon: medal(STAT_ART[order.stat].medal),
			id: order.key,
			small: order.status === "done" ? "Done" : "Missed",
			title: orderTitle(order),
			value: `${fmt(order.progress)} / ${fmt(order.goal)}`,
		}));
	return [...open, ...settled];
}

function mercRows(entry: CommunityGoalEntry): FightRow[] {
	const myRank = entry.me?.rank ?? null;
	const rows: FightRow[] = entry.top.map((merc) => ({
		id: `${merc.rank}-${merc.displayName}`,
		...(merc.rank === myRank ? { mine: true } : {}),
		num: `${merc.rank}`,
		title: merc.displayName,
		value: fmt(merc.damage),
	}));
	if (
		entry.me &&
		myRank !== null &&
		!entry.top.some((merc) => merc.rank === myRank)
	) {
		rows.push({
			id: "me",
			mine: true,
			num: `${myRank}`,
			title: "You",
			value: fmt(entry.me.damage),
		});
	}
	return rows;
}

/** Each tab's rows; a tab with none is left out. */
export function moreRows(
	entry: CommunityGoalEntry,
	now: number,
	zone: string
): Partial<Record<MoreTab, FightRow[]>> {
	const all: Record<MoreTab, FightRow[]> = {
		damage: damageRows(entry),
		mercs: mercRows(entry),
		orders: orderRows(entry, now),
		phases: phaseRows(entry, now),
		reports: reportRows(entry, zone),
	};
	const kept: Partial<Record<MoreTab, FightRow[]>> = {};
	for (const [tab, rows] of Object.entries(all) as [MoreTab, FightRow[]][]) {
		if (rows.length > 0) {
			kept[tab] = rows;
		}
	}
	return kept;
}
