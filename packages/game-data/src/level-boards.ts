// Level leaderboards: one board per class (class level, then class XP), an
// "All classes" board (class levels added up), one board per weapon (weapon
// level, then weapon XP) and a Quartermaster board per class (the levels of
// that class's weapons added up). They are scopes of GET
// /api/renown/leaderboards and answer the same entry shape as the other
// boards (rank, displayName, steamId, unit, value), with a few fields more.
//
// The API ranks from what it keeps (renown_levels, renown_weapon_mastery,
// renown_class_mastery); the rules are here so the site reads the same.
// Keep this file the same in both worktrees.

import type { MasteryClassId } from "./class-mastery";
import {
	classLevel,
	isLevelClass,
	LEVEL_CLASSES,
	LEVEL_DEFAULTS,
	type LevelTuning,
	weaponLevel,
	weaponXp,
} from "./levels";
import type { WeaponCarried } from "./weapon-carried";
import {
	WEAPON_COUNTERS,
	type WeaponCounter,
	type WeaponCounts,
} from "./weapon-counters";
import { weaponById, weaponsOfClass } from "./weapon-mastery";
import { strangeRankName } from "./weapon-progress";
import { weaponMasteryDefinition } from "./weapon-steps";
import { positiveWhole } from "./lib/numbers";

export const LEVEL_BOARD_SCOPES = [
	"class",
	"classes",
	"weapon",
	"quartermaster",
] as const;
export type LevelBoardScope = (typeof LEVEL_BOARD_SCOPES)[number];

export function isLevelBoardScope(value: unknown): value is LevelBoardScope {
	return (
		typeof value === "string" &&
		(LEVEL_BOARD_SCOPES as readonly string[]).includes(value)
	);
}

/** Most entries a level board answers, like the other boards. */
export const LEVEL_BOARD_SIZE = 50;

export interface LevelBoardEntry {
	rank: number;
	displayName: string;
	steamId: string;
	/** "level" on class and weapon boards, "levels" on the summed ones. */
	unit: string;
	/** The level, or the levels added up. */
	value: number;
	/** The XP that breaks a tie: class XP, weapon XP, or all of it. */
	xp: number;
	/** Class boards: the class mastery rank, 0 to 5. */
	masteryRank?: number;
	/** Class boards: seconds played as the class. */
	seconds?: number;
	/** Weapon boards: TF2's Strange rank name. */
	strange?: string;
	/** Weapon boards: the main count and what it counts. */
	mainCount?: number;
	mainCounter?: WeaponCounter;
}

/** One merc as the API reads them for a board. */
export interface LevelBoardMerc {
	steamId: string;
	displayName: string;
	classXp?: Readonly<Partial<Record<string, number>>>;
	classSeconds?: Readonly<Partial<Record<string, number>>>;
	/** Class mastery rank per class, 0 to 5. */
	masteryRanks?: Readonly<Partial<Record<string, number>>>;
	weaponCounts?: Readonly<Record<string, WeaponCounts>>;
	/** What the items' older rules earned (weapon-carried.ts). */
	weaponCarried?: WeaponCarried;
}

/** Highest value first, then XP; the Steam ID keeps the order fixed. */
function ranked(entries: Omit<LevelBoardEntry, "rank">[]): LevelBoardEntry[] {
	return entries
		.filter((entry) => entry.xp > 0)
		.sort(
			(a, b) =>
				b.value - a.value || b.xp - a.xp || a.steamId.localeCompare(b.steamId)
		)
		.slice(0, LEVEL_BOARD_SIZE)
		.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

/** The count a weapon board shows: healing for Medi Guns, else its Strange count. */
export function weaponMainCounter(weaponId: string): WeaponCounter {
	const definition = weaponMasteryDefinition(weaponId);
	if (!definition) {
		return "kills";
	}
	return definition.track === "medigun" ? "healing" : definition.strangeCounter;
}

export function classBoard(
	mercs: readonly LevelBoardMerc[],
	classId: MasteryClassId,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBoardEntry[] {
	return ranked(
		mercs.map((merc) => {
			const xp = positiveWhole(merc.classXp?.[classId]);
			return {
				displayName: merc.displayName,
				masteryRank: Math.min(5, positiveWhole(merc.masteryRanks?.[classId])),
				seconds: positiveWhole(merc.classSeconds?.[classId]),
				steamId: merc.steamId,
				unit: "level",
				value: classLevel(xp, tuning).level,
				xp,
			};
		})
	);
}

export function allClassesBoard(
	mercs: readonly LevelBoardMerc[],
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBoardEntry[] {
	return ranked(
		mercs.map((merc) => {
			let value = 0;
			let xp = 0;
			for (const { id } of LEVEL_CLASSES) {
				const classXp = positiveWhole(merc.classXp?.[id]);
				value += classLevel(classXp, tuning).level;
				xp += classXp;
			}
			return {
				displayName: merc.displayName,
				steamId: merc.steamId,
				unit: "levels",
				value,
				xp,
			};
		})
	);
}

export function weaponBoard(
	mercs: readonly LevelBoardMerc[],
	weaponId: string,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBoardEntry[] {
	const definition = weaponMasteryDefinition(weaponId);
	const mainCounter = weaponMainCounter(weaponId);
	return ranked(
		mercs.map((merc) => {
			const counts = merc.weaponCounts?.[weaponId] ?? {};
			const xp = weaponXp(counts, tuning);
			return {
				displayName: merc.displayName,
				mainCount: positiveWhole(counts[mainCounter]),
				mainCounter,
				steamId: merc.steamId,
				strange: strangeRankName(
					definition
						? positiveWhole(counts[definition.strangeCounter]) +
								(merc.weaponCarried?.[weaponId]?.strange ?? 0)
						: 0
				),
				unit: "level",
				value: weaponLevel(xp, tuning).level,
				xp,
			};
		})
	);
}

/** A class's weapons with any XP, their levels added up. */
export function quartermasterBoard(
	mercs: readonly LevelBoardMerc[],
	classId: MasteryClassId,
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBoardEntry[] {
	const weapons = weaponsOfClass(classId);
	return ranked(
		mercs.map((merc) => {
			let value = 0;
			let xp = 0;
			for (const weapon of weapons) {
				const weaponXpNow = weaponXp(
					merc.weaponCounts?.[weapon.id] ?? {},
					tuning
				);
				if (weaponXpNow > 0) {
					value += weaponLevel(weaponXpNow, tuning).level;
					xp += weaponXpNow;
				}
			}
			return {
				displayName: merc.displayName,
				steamId: merc.steamId,
				unit: "levels",
				value,
				xp,
			};
		})
	);
}

/** The board of a scope, or null when its class or weapon is unknown. */
export function levelBoard(
	scope: LevelBoardScope,
	target: { classId?: string; weaponId?: string },
	mercs: readonly LevelBoardMerc[],
	tuning: LevelTuning = LEVEL_DEFAULTS
): LevelBoardEntry[] | null {
	switch (scope) {
		case "classes":
			return allClassesBoard(mercs, tuning);
		case "class":
			return isLevelClass(target.classId)
				? classBoard(mercs, target.classId, tuning)
				: null;
		case "quartermaster":
			return isLevelClass(target.classId)
				? quartermasterBoard(mercs, target.classId, tuning)
				: null;
		case "weapon":
			return target.weaponId && weaponById(target.weaponId)
				? weaponBoard(mercs, target.weaponId, tuning)
				: null;
		default:
			return null;
	}
}

/** Reads a level board's entries back (the site); bad rows are dropped. */
export function parseLevelBoard(value: unknown): LevelBoardEntry[] {
	const entries =
		value && typeof value === "object"
			? (value as { entries?: unknown }).entries
			: undefined;
	if (!Array.isArray(entries)) {
		return [];
	}
	return entries.flatMap((raw): LevelBoardEntry[] => {
		const row =
			raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
		if (
			typeof row.steamId !== "string" ||
			typeof row.displayName !== "string"
		) {
			return [];
		}
		const counter = WEAPON_COUNTERS.find((entry) => entry === row.mainCounter);
		return [
			{
				displayName: row.displayName,
				rank: Math.max(1, positiveWhole(row.rank)),
				steamId: row.steamId,
				unit: typeof row.unit === "string" ? row.unit : "level",
				value: positiveWhole(row.value),
				xp: positiveWhole(row.xp),
				...(row.masteryRank !== undefined
					? { masteryRank: Math.min(5, positiveWhole(row.masteryRank)) }
					: {}),
				...(row.seconds !== undefined
					? { seconds: positiveWhole(row.seconds) }
					: {}),
				...(typeof row.strange === "string" ? { strange: row.strange } : {}),
				...(row.mainCount !== undefined
					? { mainCount: positiveWhole(row.mainCount) }
					: {}),
				...(counter ? { mainCounter: counter } : {}),
			},
		];
	});
}
