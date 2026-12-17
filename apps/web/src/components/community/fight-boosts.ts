// What boosts the fight now (goal-view.tsx's Boosts row): the class the boss
// is weak to today, the daily part to break, crit hours, the vote's rule,
// and a Last Stand, an escort, a killstreak, an ÜberCharge or a counterattack
// to stop while one runs.
// One tile each; a boost that does not run has no tile. No markup.

import { sentenceCase } from "@/lib/sentence-case";

import { CLASS_ICON_URLS } from "../portal/shared";
import { fmt, times } from "./community-words";
import { fightLive, medal, STAT_ART } from "./fight-facts";
import type { CommunityGoalEntry } from "./use-community-goals";

export const CRIT_ICON = "/assets/tf2/mannup/pow-crit.webp";
export const DAMAGE_ICON = "/assets/renown/robots/soldier.png";
export const REPAIR_ICON = "/assets/renown/robots/engineer.png";

export interface Boost {
	icon: string;
	id: string;
	label: string;
	value: string;
}

/** "20 Dec, 13:00" in the merc's own time. */
export function localWhen(at: number): string {
	return new Date(at).toLocaleString("en-GB", {
		day: "numeric",
		hour: "2-digit",
		hour12: false,
		minute: "2-digit",
		month: "short",
	});
}

/** "13:00" in the merc's own time. */
export function localTime(at: number): string {
	return new Date(at).toLocaleTimeString("en-GB", {
		hour: "2-digit",
		hour12: false,
		minute: "2-digit",
	});
}

const HOUR = 3_600_000;

export function fightBoosts(entry: CommunityGoalEntry, now: number): Boost[] {
	if (!fightLive(entry, now)) {
		return [];
	}
	const { definition, state } = entry;
	const boosts: Boost[] = [];
	const weak = definition.classWeakPoint;
	if (state.weakClass && weak) {
		boosts.push({
			icon: CLASS_ICON_URLS[state.weakClass] ?? DAMAGE_ICON,
			id: "weak",
			label: `${sentenceCase(state.weakClass)} damage today`,
			value: times(weak.multiplier),
		});
	}
	const part = state.component;
	if (part && !part.brokenAt && Date.parse(part.endsAt) > now) {
		boosts.push({
			icon: medal(STAT_ART[part.stat].medal),
			id: "part",
			label: `${STAT_ART[part.stat].name} today, ${fmt(part.progress)} / ${fmt(part.goal)}`,
			value: fmt(part.bonus),
		});
	}
	const crit = state.critHours;
	if (crit) {
		const active = crit.active && Date.parse(crit.active.endsAt) > now;
		const next = crit.windows.find(
			(window) => Date.parse(window.startsAt) > now
		);
		if (active && crit.active) {
			boosts.push({
				icon: CRIT_ICON,
				id: "crit",
				label: `Crit hours, until ${localTime(Date.parse(crit.active.endsAt))}`,
				value: times(crit.multiplier),
			});
		} else if (next) {
			boosts.push({
				icon: CRIT_ICON,
				id: "crit",
				label: `Crit hours, ${localWhen(Date.parse(next.startsAt))}`,
				value: times(crit.multiplier),
			});
		}
	}
	const rule = state.modifier;
	if (rule && rule.damageMultiplier !== 1) {
		boosts.push({
			icon: DAMAGE_ICON,
			id: "vote-damage",
			label: "Our damage, by vote",
			value: times(rule.damageMultiplier),
		});
	}
	if (rule && rule.regenMultiplier !== 1) {
		boosts.push({
			icon: REPAIR_ICON,
			id: "vote-repairs",
			label: "Its repairs, by vote",
			value: times(rule.regenMultiplier),
		});
	}
	const stand = definition.phases[state.phase]?.lastStand;
	const end = Date.parse(definition.endsAt);
	if (stand && (!stand.finalHours || now >= end - stand.finalHours * HOUR)) {
		boosts.push({
			icon: medal(STAT_ART[stand.stat].medal),
			id: "last-stand",
			label: `${stand.name} on ${STAT_ART[stand.stat].name.toLowerCase()}`,
			value: `+${fmt(stand.bonus)}`,
		});
	}
	if (state.escort && state.escort.hp > 0) {
		boosts.push({
			icon: CLASS_ICON_URLS.medic ?? REPAIR_ICON,
			id: "escort",
			label: `${state.escort.name}, ${fmt(state.escort.hp)} HP left`,
			value: `+${fmt(state.escort.healPerHour)}/h`,
		});
	}
	if (state.killstreak && state.killstreak.multiplier > 1) {
		boosts.push({
			icon: medal("killfeed-regular"),
			id: "killstreak",
			label: state.killstreak.name,
			value: times(state.killstreak.multiplier),
		});
	}
	const uber = state.uber?.active;
	if (state.uber && uber && Date.parse(uber.endsAt) > now) {
		boosts.push({
			icon: medal("field-medic"),
			id: "uber",
			label: `${state.uber.name}, ${state.uber.label}`,
			value: `${fmt(uber.progress)} / ${fmt(uber.goal)}`,
		});
	}
	const counter = state.counterattack;
	if (counter && counter.today < counter.minDamage) {
		boosts.push({
			icon: medal("nest-breaker"),
			id: "counterattack",
			label: `${counter.name} unless we deal ${fmt(counter.minDamage)} today, ${fmt(counter.today)} so far`,
			value: `+${fmt(counter.heal)}`,
		});
	}
	return boosts;
}
