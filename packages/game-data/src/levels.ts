// Levels: career prestige, season stars, class levels and weapon levels.
//
// - Career prestige: each Casual tier past the first is a prestige, from
//   Prestige I (tier 2, career rank 151) to Prestige VII (tier 8).
// - Season stars: season XP past level 100 keeps counting, and every
//   10,000 XP of it is one star. Stars start over with the season.
// - Class level: every XP a merc earns also goes to the class they were
//   playing. Levels 1 to 50.
// - Weapon level: worked out from the weapon mastery counts the API already
//   keeps. Levels 1 to 30, with a badge ring at 10, 20 and 30.
//
// Milestones pay titles, banners, spell shards and bars, never XP, so XP
// never loops. Nothing here is sold and nothing changes combat. Every number
// is an admin tunable (tunables.ts, section "levels"); the rules take the
// values in force and fall back to LEVEL_DEFAULTS.
//
// Shared by the plugin's announcements, the API and the site. Keep this file
// the same in both worktrees.

import type { MasteryClassId } from "./class-mastery";
import {
	WEAPON_COUNTERS,
	type WeaponCounter,
	type WeaponCounts,
} from "./weapon-counters";
import { positiveWhole } from "./lib/numbers";

// ---------- The numbers (admin tunables) ----------

export interface LevelTuning {
	/** Top class level. */
	classMaxLevel: number;
	/** The last level of the first and of the second step band. */
	classStepLevels: readonly number[];
	/** XP to leave a level, per band: up to 10, up to 25, after. */
	classStepXp: readonly number[];
	/** Class levels that pay: banner, then the two titles. */
	classMilestones: readonly number[];
	/** Spell shards each class milestone pays. */
	classMilestoneShards: readonly number[];
	/** Top weapon level. */
	weaponMaxLevel: number;
	/** XP to leave weapon level 1. */
	weaponStepXp: number;
	/** How much more each next weapon level costs, in percent. */
	weaponStepGrowth: number;
	/** Weapon XP per count, in WEAPON_COUNTERS order. */
	weaponXpPer: readonly number[];
	/** Weapon levels that give the weapon a badge ring. */
	weaponRings: readonly number[];
	/** Australium bars the top weapon level pays. */
	weaponTopBars: number;
	/** Spell shards each prestige pays. */
	prestigeShards: number;
	/** Season XP past level 100 that makes one star. */
	starXp: number;
	/** Australium bars each star pays. */
	starBars: number;
	/** Spell shards each star pays. */
	starShards: number;
	/** Stars that pay the three season titles. */
	starTitleAt: readonly number[];
}

/** Weapon XP per count: kills*10, giants*40, tankDamage/100, healing/50... */
const WEAPON_XP_PER: Readonly<Record<WeaponCounter, number>> = {
	allies: 5,
	backstabs: 10,
	blocked: 0.02,
	boosted: 5,
	busters: 50,
	charges: 30,
	clears: 100,
	covered: 4,
	crits: 5,
	giants: 40,
	headshots: 5,
	healing: 0.02,
	kills: 10,
	repaired: 0.01,
	saves: 40,
	sentryKills: 5,
	tankDamage: 0.01,
	uses: 5,
	worn: 2,
	wornGiants: 10,
};

export const LEVEL_DEFAULTS: LevelTuning = {
	classMaxLevel: 50,
	classMilestoneShards: [25, 50, 100],
	classMilestones: [10, 25, 50],
	classStepLevels: [10, 25],
	classStepXp: [1000, 2000, 3500],
	prestigeShards: 50,
	starBars: 1,
	starShards: 10,
	starTitleAt: [5, 10, 25],
	starXp: 10_000,
	weaponMaxLevel: 30,
	weaponRings: [10, 20, 30],
	weaponStepGrowth: 10,
	weaponStepXp: 500,
	weaponTopBars: 3,
	weaponXpPer: WEAPON_COUNTERS.map((counter) => WEAPON_XP_PER[counter]),
};

/** The three season titles, by star milestone. */
export const STAR_TITLES: readonly string[] = [
	"Overtime",
	"Double Shift",
	"Company Man",
];

export const LEVEL_CLASSES: readonly { id: MasteryClassId; label: string }[] = [
	{ id: "scout", label: "Scout" },
	{ id: "soldier", label: "Soldier" },
	{ id: "pyro", label: "Pyro" },
	{ id: "demoman", label: "Demoman" },
	{ id: "heavy", label: "Heavy" },
	{ id: "engineer", label: "Engineer" },
	{ id: "medic", label: "Medic" },
	{ id: "sniper", label: "Sniper" },
	{ id: "spy", label: "Spy" },
];

const CLASS_IDS = new Set<string>(LEVEL_CLASSES.map((entry) => entry.id));

export function isLevelClass(value: unknown): value is MasteryClassId {
	return typeof value === "string" && CLASS_IDS.has(value);
}

export function levelClassLabel(classId: string): string {
	return LEVEL_CLASSES.find((entry) => entry.id === classId)?.label ?? classId;
}

// ---------- A level bar ----------

/** Where a merc stands on one level track. */
export interface LevelBar {
	level: number;
	/** XP earned past the start of this level. */
	xpIntoLevel: number;
	/** XP this level takes in all; 0 at the top. */
	xpForLevel: number;
	/** XP still to go to the next level; 0 at the top. */
	xpToNext: number;
	totalXp: number;
	maxed: boolean;
}

function levelBar(
	xp: number,
	top: number,
	stepOf: (level: number) => number
): LevelBar {
	const totalXp = positiveWhole(xp);
	let level = 1;
	let left = totalXp;
	while (level < top) {
		const step = Math.max(1, stepOf(level));
		if (left < step) {
			break;
		}
		left -= step;
		level += 1;
	}
	const maxed = level >= top;
	const step = maxed ? 0 : Math.max(1, stepOf(level));
	return {
		level,
		maxed,
		totalXp,
		xpForLevel: step,
		xpIntoLevel: maxed ? 0 : left,
		xpToNext: maxed ? 0 : step - left,
	};
}

// ---------- Class levels ----------

/** XP to go from a class level to the next. */
export function classStepXp(
	level: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): number {
	const [first = 10, second = 25] = tuning.classStepLevels;
	const [a = 1000, b = 2000, c = 3500] = tuning.classStepXp;
	if (level <= first) {
		return a;
	}
	return level <= second ? b : c;
}

export function classLevel(
	xp: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBar {
	return levelBar(xp, tuning.classMaxLevel, (level) =>
		classStepXp(level, tuning)
	);
}

/** Total class XP to reach a level. */
export function classXpForLevel(
	level: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): number {
	let total = 0;
	for (let at = 1; at < Math.min(level, tuning.classMaxLevel); at++) {
		total += classStepXp(at, tuning);
	}
	return total;
}

// ---------- Weapon levels ----------

/** A weapon's XP from its lifetime counts. */
export function weaponXp(
	counts: WeaponCounts,
	tuning: LevelTuning = LEVEL_DEFAULTS
): number {
	let total = 0;
	WEAPON_COUNTERS.forEach((counter, index) => {
		total += positiveWhole(counts[counter]) * (tuning.weaponXpPer[index] ?? 0);
	});
	// A hair over, so 300 tank damage at 0.01 is 3, not 2.9999.
	return Math.floor(total + 1e-6);
}

/** XP to go from a weapon level to the next: 500, then 10% more each level. */
export function weaponStepXp(
	level: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): number {
	const growth = 1 + tuning.weaponStepGrowth / 100;
	return Math.round(tuning.weaponStepXp * growth ** Math.max(0, level - 1));
}

export interface WeaponLevel extends LevelBar {
	/** The highest ring reached (10, 20, 30), or 0. */
	ring: number;
}

export function weaponLevel(
	xp: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): WeaponLevel {
	const bar = levelBar(xp, tuning.weaponMaxLevel, (level) =>
		weaponStepXp(level, tuning)
	);
	const ring = Math.max(
		0,
		...tuning.weaponRings.filter((at) => at <= bar.level)
	);
	return { ...bar, ring };
}

// ---------- Career prestige (TF2's Casual curve) ----------

/** XP to leave a Casual level, as the plugin's progression.inc has it. */
function casualStep(level: number): number {
	if (level <= 26) return 750;
	if (level <= 51) return 1250;
	if (level <= 76) return 2000;
	if (level <= 101) return 3000;
	if (level <= 126) return 4500;
	return 7000;
}

/** XP from level 1 to a Casual level, within one tier. */
export function casualXpForLevel(level: number): number {
	let total = 0;
	for (let at = 2; at <= Math.min(150, level); at++) {
		total += casualStep(at);
	}
	return total;
}

/** XP of one whole Casual tier, levels 1 to 150. */
export const CASUAL_TIER_XP = casualXpForLevel(150);

/** Season XP at level 100: past it, season XP makes stars. */
export const SEASON_CAP_XP = casualXpForLevel(100);

export const PRESTIGE_MAX = 7;

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"] as const;

export function prestigeNumeral(prestige: number): string {
	return NUMERALS[prestige - 1] ?? "";
}

/** "Prestige III", or "" before the first. */
export function prestigeTitle(prestige: number): string {
	return prestige >= 1 && prestige <= PRESTIGE_MAX
		? `Prestige ${prestigeNumeral(prestige)}`
		: "";
}

export interface PrestigeState {
	/** 0 before rank 151, then 1 to 7. */
	prestige: number;
	/** The Casual tier, 1 to 8: the badge shell. */
	tier: number;
	/** Career rank: 150 per tier, and it keeps counting after tier 8. */
	rank: number;
	careerXp: number;
	title: string;
}

/** The career's prestige, from career XP. */
export function careerPrestige(careerXp: number): PrestigeState {
	const xp = positiveWhole(careerXp);
	const rawTier = xp <= 0 ? 1 : Math.floor((xp - 1) / CASUAL_TIER_XP) + 1;
	const tier = Math.min(8, rawTier);
	const intoTier = xp - (rawTier - 1) * CASUAL_TIER_XP;
	let level = 1;
	for (let at = 2; at <= 150; at++) {
		if (intoTier >= casualXpForLevel(at)) {
			level = at;
		}
	}
	const prestige = Math.min(PRESTIGE_MAX, tier - 1);
	return {
		careerXp: xp,
		prestige,
		rank: (rawTier - 1) * 150 + level,
		tier,
		title: prestigeTitle(prestige),
	};
}

// ---------- Season stars ----------

export interface SeasonStars {
	/** Season XP past level 100. */
	overtimeXp: number;
	stars: number;
	/** XP toward the next star. */
	xpIntoStar: number;
	xpPerStar: number;
	/** The best season title held, or "". */
	title: string;
}

export function seasonStars(
	overtimeXp: number,
	tuning: LevelTuning = LEVEL_DEFAULTS
): SeasonStars {
	const xp = positiveWhole(overtimeXp);
	const per = Math.max(1, tuning.starXp);
	const stars = Math.floor(xp / per);
	let title = "";
	tuning.starTitleAt.forEach((at, index) => {
		if (stars >= at) {
			title = STAR_TITLES[index] ?? title;
		}
	});
	return { overtimeXp: xp, stars, title, xpIntoStar: xp % per, xpPerStar: per };
}
