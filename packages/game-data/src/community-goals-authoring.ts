// Community goals: the building blocks every built-in boss is written with
// (the rotation's and the Smissmas ones). Speakers, damage sources, metal
// tiers, the voice lines every boss shares, the opening phase, weekly
// rewards and the wild mechanics' shapes. Not re-exported: the goals are.

import type { CommunityStat } from "./community-goals-counters";
import type {
	CommunityComponent,
	CommunityContributorTier,
	CommunityCounterattack,
	CommunityCritHours,
	CommunityDamageSource,
	CommunityEscort,
	CommunityKillstreak,
	CommunityPhase,
	CommunityReward,
	CommunityUber,
	CommunityVoiceCue,
	CommunityVoiceLine,
} from "./community-goals-definition";
import { formatCommunityNumber } from "./community-goals-plan";

export const ADMIN = "The Administrator";
export const GRAY = "Gray Mann";

export type VoiceLines = Partial<
	Record<CommunityVoiceCue, readonly CommunityVoiceLine[]>
>;

export function damageSource(
	id: string,
	stat: CommunityStat,
	weight: number,
	label: string,
	verb: string,
	unit: readonly [string, string],
	extra: Partial<CommunityDamageSource> = {}
): CommunityDamageSource {
	return { id, label, stat, unit, verb, weight, ...extra };
}

const METALS = ["bronze", "silver", "gold", "australium"] as const;

/** Bronze to Australium "<Metal> <noun>" tiers, from the least damage and
 * the XP of each. */
export function contributorTiers(
	noun: string,
	minDamage: readonly [number, number, number, number],
	xp: readonly [number, number, number, number]
): CommunityContributorTier[] {
	return METALS.map((metal, index) => ({
		id: metal,
		metal,
		minDamage: minDamage[index] ?? 0,
		name: `${metal[0]?.toUpperCase()}${metal.slice(1)} ${noun}`,
		xp: xp[index] ?? 0,
	}));
}

/** The lines of a boss's own dress for the stock cues. */
export interface BossVoiceTheme {
	defeated: readonly CommunityVoiceLine[];
	/** Gray Mann's line when it escapes. */
	escaped: string;
	/** Gray Mann's line when an order is missed. */
	missed: string;
	/** Gray Mann's line when it repairs. */
	repair: string;
	/** Gray Mann's line when a bulletin goes up. */
	sabotage: string;
	start: readonly CommunityVoiceLine[];
}

/** The stock cues every boss has: its theme's lines and the Administrator's
 * that every boss shares. */
export function stockVoice(boss: string, theme: BossVoiceTheme): VoiceLines {
	return {
		defeated: theme.defeated,
		escaped: [
			{ by: GRAY, line: theme.escaped },
			{
				by: ADMIN,
				line: `${boss} walked out the front door. I am docking everyone's pay.`,
			},
		],
		"objective-done": [
			{ by: ADMIN, line: "Order filled. Adequate." },
			{ by: ADMIN, line: "On time, for once. Do not let it go to your heads." },
		],
		"objective-missed": [
			{ by: GRAY, line: theme.missed },
			{
				by: ADMIN,
				line: "You missed the deadline. I will remember this at bonus time.",
			},
		],
		"plates-broken": [{ by: ADMIN, line: "The plating is off. Now hit it." }],
		repair: [
			{ by: GRAY, line: theme.repair },
			{ by: ADMIN, line: "It is repairing itself. Stop it doing that." },
		],
		sabotage: [
			{ by: GRAY, line: theme.sabotage },
			{ by: ADMIN, line: "Bad news, mercenaries. Read the bulletin." },
		],
		start: theme.start,
		vote: [
			{
				by: ADMIN,
				line: "The mercenaries have voted. I have decided to allow it.",
			},
		],
	};
}

/** A fight's first phase: no armour, base repairs. */
export function openingPhase(name: string, line: string): CommunityPhase {
	return { armor: 1, at: 1, line, name, regenMultiplier: 1 };
}

/** The five rewards of a weekly boss, by id prefix. */
export interface WeeklyRewardTheme {
	early: { description: string; hours: number; name: string; xp: number };
	id: string;
	title: { itemId: string; minDamage: number; name: string };
	topXp: number;
	trophy: string;
	/** "+1,500 XP" or a dressed name for the win XP. */
	winName: string;
	/** "+500 XP" or a dressed name for the XP everyone gets. */
	xpName: string;
}

export function weeklyRewards(theme: WeeklyRewardTheme): CommunityReward[] {
	const { early, id, title } = theme;
	return [
		{
			description: "For every merc who dealt damage this week, win or lose.",
			id: `${id}-xp`,
			kind: "xp",
			name: theme.xpName,
			when: "always",
			who: "everyone",
			xp: 500,
		},
		{
			description: "On top, if it goes down before Tuesday.",
			id: `${id}-win-xp`,
			kind: "xp",
			name: theme.winName,
			when: "defeat",
			who: "everyone",
			xp: 1500,
		},
		{
			description: "A title for your profile and the lobby.",
			id: `${id}-title`,
			itemId: title.itemId,
			kind: "title",
			minDamage: title.minDamage,
			name: title.name,
			when: "defeat",
			who: "everyone",
		},
		{
			description: early.description,
			earlyHours: early.hours,
			id: `${id}-early`,
			kind: "xp",
			name: early.name,
			when: "early",
			who: "everyone",
			xp: early.xp,
		},
		{
			description: `A trophy page in the Collector's Book and +${formatCommunityNumber(theme.topXp)} XP, for the 10 mercs who hit hardest.`,
			id: `${id}-top`,
			kind: "trophy",
			name: theme.trophy,
			top: 10,
			when: "defeat",
			who: "top",
			xp: theme.topXp,
		},
	];
}

// ---------- The wild mechanics' shapes ----------

/** Hours in a row of `min` keep the streak: +2% an hour up to `max`. */
export function killstreakOf(
	name: string,
	stat: CommunityStat | "damage",
	min: number,
	max: number
): CommunityKillstreak {
	return { announceEvery: 5, max, min, name, stat, step: 0.02 };
}

/** Two hours at double damage, `perWeek` times a week. */
export function critHoursOf(
	name: string,
	perWeek: number,
	announced: boolean
): CommunityCritHours {
	return { announced, hours: 2, multiplier: 2, name, perWeek };
}

/** An ÜberCharge twice a week; `label` has {goal} for the count. */
export function uberOf(rule: {
	class?: string;
	goal: number;
	hours: number;
	label: string;
	name: string;
	stat: CommunityStat;
}): CommunityUber {
	return {
		...(rule.class ? { class: rule.class } : {}),
		goal: rule.goal,
		hours: rule.hours,
		label: rule.label.replaceAll("{goal}", formatCommunityNumber(rule.goal)),
		name: rule.name,
		perWeek: 2,
		stat: rule.stat,
	};
}

/** A day under a quarter of the day's budget repairs `healShare` of health. */
export function counterattackOf(
	name: string,
	maxHp: number,
	days: number,
	healShare: number
): CommunityCounterattack {
	return {
		heal: Math.round(maxHp * healShare),
		minDamage: Math.max(1, Math.round((maxHp / days) * 0.25)),
		name,
	};
}

/** A part left showing each day; breaking it hits for `bonusShare` of health. */
export function componentPool(
	maxHp: number,
	bonusShare: number,
	parts: readonly {
		goal: number;
		id: string;
		name: string;
		stat: CommunityStat;
	}[]
): { pool: CommunityComponent[] } {
	const bonus = Math.round(maxHp * bonusShare);
	return {
		pool: parts.map((part) => ({
			bonus,
			goal: part.goal,
			id: part.id,
			name: part.name,
			stat: part.stat,
		})),
	};
}

/** A healer escort of `share` of the boss's health: it repairs half the base
 * rate more while it stands and falls for 125% of its health. */
export function healerEscort(
	name: string,
	sources: readonly string[],
	maxHp: number,
	regenPerHour: number,
	share: number
): CommunityEscort {
	const hp = Math.round(maxHp * share);
	return {
		bonus: Math.round(hp * 1.25),
		healPerHour: Math.max(1, Math.round(regenPerHour * 0.5)),
		hp,
		name,
		sources,
	};
}
