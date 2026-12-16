// Levels: what GET /api/renown/levels answers, how the API builds it, and
// how the site reads it back. The rules are in levels.ts, the milestones in level-rewards.ts; the Locker items
// the milestones give are in cosmetics.ts. Keep this file the same in both worktrees.

import type { MasteryClassId } from "./class-mastery";
import {
	careerPrestige,
	classLevel,
	isLevelClass,
	LEVEL_CLASSES,
	LEVEL_DEFAULTS,
	type LevelBar,
	type LevelTuning,
	PRESTIGE_MAX,
	type PrestigeState,
	prestigeTitle,
	type SeasonStars,
	STAR_TITLES,
	seasonStars,
	weaponLevel,
	weaponXp,
} from "./levels";
import type { WeaponCarried } from "./weapon-carried";
import {
	WEAPON_COUNTERS,
	type WeaponCounter,
	type WeaponCounts,
} from "./weapon-counters";
import { classMilestoneItem, starTitleItem } from "./level-rewards";
import { weaponById, weaponsOfClass } from "./weapon-mastery";
import { strangeRankName } from "./weapon-progress";
import { weaponMasteryDefinition } from "./weapon-steps";
import { positiveWhole } from "./lib/numbers";

// ---------- The answer ----------

/** A class's stats, from the weapon mastery counts of its weapons. */
export type ClassStats = Readonly<Record<WeaponCounter, number>>;

export interface WeaponLevelEntry extends LevelBar {
	id: string;
	/** The highest badge ring reached (10, 20, 30), or 0. */
	ring: number;
	counts: WeaponCounts;
	/** TF2's Strange rank name of its main count. */
	strange: string;
	strangeCount: number;
}

export interface ClassLevelEntry extends LevelBar {
	classId: MasteryClassId;
	/** Seconds played as this class. */
	seconds: number;
	stats: ClassStats;
	/** This class's weapons with any count, highest level first. */
	weapons: WeaponLevelEntry[];
}

export interface LevelsAnswer {
	steamId: string | null;
	prestige: PrestigeState;
	season: SeasonStars & { seasonNumber: number | null };
	/** All nine classes, in TF2's order. */
	classes: ClassLevelEntry[];
	/** Titles the milestones gave, as the API paid them. */
	titles: string[];
}

// Counters that count every weapon in the loadout at once. A class's figure
// for them is the best one weapon has, so it is never counted three times.
const LOADOUT_COUNTERS = new Set<WeaponCounter>([
	"worn",
	"wornGiants",
	"clears",
	"boosted",
	"sentryKills",
	"uses",
]);

/** A class's stats: the "with" counts added up, loadout counts at their best. */
export function classStats(
	classId: MasteryClassId,
	counts: Readonly<Record<string, WeaponCounts>>
): ClassStats {
	const out = Object.fromEntries(
		WEAPON_COUNTERS.map((counter) => [counter, 0])
	) as Record<WeaponCounter, number>;
	for (const weapon of weaponsOfClass(classId)) {
		const weaponCounts = counts[weapon.id];
		if (!weaponCounts) {
			continue;
		}
		for (const counter of WEAPON_COUNTERS) {
			const value = positiveWhole(weaponCounts[counter]);
			out[counter] = LOADOUT_COUNTERS.has(counter)
				? Math.max(out[counter], value)
				: out[counter] + value;
		}
	}
	return out;
}

/**
 * One weapon's level entry, from its counts. `strangeCarried` is the Strange
 * count its older rules earned (weapon-carried.ts).
 */
export function weaponLevelEntry(
	id: string,
	counts: WeaponCounts,
	tuning: LevelTuning = LEVEL_DEFAULTS,
	strangeCarried = 0
): WeaponLevelEntry {
	const definition = weaponMasteryDefinition(id);
	const strangeCount = definition
		? positiveWhole(counts[definition.strangeCounter]) + strangeCarried
		: 0;
	return {
		...weaponLevel(weaponXp(counts, tuning), tuning),
		counts,
		id,
		strange: strangeRankName(strangeCount),
		strangeCount,
	};
}

export interface LevelsInput {
	steamId: string | null;
	careerXp: number;
	seasonOvertimeXp: number;
	seasonNumber: number | null;
	classXp: Readonly<Partial<Record<string, number>>>;
	classSeconds: Readonly<Partial<Record<string, number>>>;
	weaponCounts: Readonly<Record<string, WeaponCounts>>;
	/** What the items' older rules earned (weapon-carried.ts). */
	weaponCarried?: WeaponCarried;
	/** Milestone keys paid: their titles are listed. */
	paid: readonly string[];
}

/** The levels answer, from what the API keeps. */
export function buildLevelsAnswer(
	input: LevelsInput,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelsAnswer {
	const classes = LEVEL_CLASSES.map(({ id }): ClassLevelEntry => {
		const weapons = weaponsOfClass(id)
			.filter((weapon) => input.weaponCounts[weapon.id])
			.map((weapon) =>
				weaponLevelEntry(
					weapon.id,
					input.weaponCounts[weapon.id] ?? {},
					tuning,
					input.weaponCarried?.[weapon.id]?.strange
				)
			)
			.filter((entry) => entry.totalXp > 0 || entry.strangeCount > 0)
			.sort((a, b) => b.totalXp - a.totalXp || a.id.localeCompare(b.id));
		return {
			...classLevel(input.classXp[id] ?? 0, tuning),
			classId: id,
			seconds: positiveWhole(input.classSeconds[id]),
			stats: classStats(id, input.weaponCounts),
			weapons,
		};
	});
	return {
		classes,
		prestige: careerPrestige(input.careerXp),
		season: {
			...seasonStars(input.seasonOvertimeXp, tuning),
			seasonNumber: input.seasonNumber,
		},
		steamId: input.steamId,
		titles: levelTitles(input.paid, tuning),
	};
}

/** The titles a set of paid keys gives, in a fixed order. */
export function levelTitles(
	paid: readonly string[],
	tuning: LevelTuning = LEVEL_DEFAULTS
): string[] {
	const titles = new Set<string>();
	for (const key of paid) {
		const parts = key.split(":");
		if (parts[0] === "prestige") {
			titles.add(prestigeTitle(Number(parts[1])));
		} else if (parts[0] === "star") {
			const index = tuning.starTitleAt.indexOf(Number(parts[2]));
			const item = index >= 0 ? starTitleItem(index) : null;
			if (item) titles.add(item.name);
		} else if (parts[0] === "class" && isLevelClass(parts[1])) {
			const item = classMilestoneItem(
				parts[1],
				tuning.classMilestones.indexOf(Number(parts[2]))
			);
			if (item?.kind === "title") titles.add(item.name);
		}
	}
	titles.delete("");
	return [...titles].sort();
}

// ---------- Reading it back (the site) ----------

function record(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function bar(fields: Record<string, unknown>, top: number): LevelBar {
	const level = Math.min(top, Math.max(1, positiveWhole(fields.level)));
	const xpForLevel = positiveWhole(fields.xpForLevel);
	const xpIntoLevel = Math.min(xpForLevel, positiveWhole(fields.xpIntoLevel));
	const maxed = fields.maxed === true || level >= top;
	return {
		level,
		maxed,
		totalXp: positiveWhole(fields.totalXp),
		xpForLevel: maxed ? 0 : xpForLevel,
		xpIntoLevel: maxed ? 0 : xpIntoLevel,
		xpToNext: maxed ? 0 : Math.max(0, xpForLevel - xpIntoLevel),
	};
}

function counts(value: unknown): WeaponCounts {
	const fields = record(value);
	const out: Partial<Record<WeaponCounter, number>> = {};
	for (const counter of WEAPON_COUNTERS) {
		const amount = positiveWhole(fields[counter]);
		if (amount > 0) out[counter] = amount;
	}
	return out;
}

function parseWeapon(
	value: unknown,
	tuning: LevelTuning
): WeaponLevelEntry | null {
	const fields = record(value);
	const id = typeof fields.id === "string" ? fields.id : "";
	if (!weaponById(id)) {
		return null;
	}
	const strangeCount = positiveWhole(fields.strangeCount);
	const level = bar(fields, tuning.weaponMaxLevel);
	return {
		...level,
		counts: counts(fields.counts),
		id,
		ring: Math.max(0, ...tuning.weaponRings.filter((at) => at <= level.level)),
		strange:
			typeof fields.strange === "string" && fields.strange.trim()
				? fields.strange.trim()
				: strangeRankName(strangeCount),
		strangeCount,
	};
}

/** Reads either levels route; null when the answer is not one. */
export function parseLevels(
	value: unknown,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelsAnswer | null {
	const root = record(value);
	if (!Array.isArray(root.classes)) {
		return null;
	}
	const byClass = new Map<string, Record<string, unknown>>();
	for (const entry of root.classes) {
		const fields = record(entry);
		if (isLevelClass(fields.classId)) byClass.set(fields.classId, fields);
	}
	const classes = LEVEL_CLASSES.map(({ id }): ClassLevelEntry => {
		const fields = byClass.get(id) ?? {};
		const stats = counts(fields.stats);
		return {
			...bar(fields, tuning.classMaxLevel),
			classId: id,
			seconds: positiveWhole(fields.seconds),
			stats: Object.fromEntries(
				WEAPON_COUNTERS.map((counter) => [counter, stats[counter] ?? 0])
			) as ClassStats,
			weapons: (Array.isArray(fields.weapons) ? fields.weapons : [])
				.map((weapon) => parseWeapon(weapon, tuning))
				.filter((weapon): weapon is WeaponLevelEntry => weapon !== null),
		};
	});
	const prestigeFields = record(root.prestige);
	const prestige = Math.min(
		PRESTIGE_MAX,
		positiveWhole(prestigeFields.prestige)
	);
	const seasonFields = record(root.season);
	const seasonNumber = seasonFields.seasonNumber;
	return {
		classes,
		prestige: {
			careerXp: positiveWhole(prestigeFields.careerXp),
			prestige,
			rank: Math.max(1, positiveWhole(prestigeFields.rank)),
			tier: Math.min(
				8,
				Math.max(1, positiveWhole(prestigeFields.tier), prestige + 1)
			),
			title: prestigeTitle(prestige),
		},
		season: {
			overtimeXp: positiveWhole(seasonFields.overtimeXp),
			seasonNumber:
				typeof seasonNumber === "number" && Number.isInteger(seasonNumber)
					? seasonNumber
					: null,
			stars: positiveWhole(seasonFields.stars),
			title:
				typeof seasonFields.title === "string" &&
				STAR_TITLES.includes(seasonFields.title)
					? seasonFields.title
					: "",
			xpIntoStar: positiveWhole(seasonFields.xpIntoStar),
			xpPerStar: Math.max(
				1,
				positiveWhole(seasonFields.xpPerStar) || tuning.starXp
			),
		},
		steamId: typeof root.steamId === "string" ? root.steamId : null,
		titles: Array.isArray(root.titles)
			? root.titles.filter(
					(title): title is string => typeof title === "string"
				)
			: [],
	};
}
