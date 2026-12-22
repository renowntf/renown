// Levels on the site: picks what each screen shows from the levels answer.
// The rules (steps, rings, prestige, stars) live in game-data levels.ts;
// nothing here decides a level, it only reads one.

import type {
	ClassLevelEntry,
	LevelsAnswer,
	MasteryClassId,
	WeaponCounter,
	WeaponCounts,
	WeaponLevelEntry,
} from "@renown/game-data";
import {
	LEVEL_CLASSES,
	LEVEL_DEFAULTS,
	strangeRankName,
	WEAPON_COUNTERS,
	weaponById,
} from "@renown/game-data";

// ---------- Numbers ----------

/** Time played: "45 min", "3 h 20 min", then whole hours; no words for no
 *  time (the caller leaves the cell or the line out). */
export function formatPlayTime(seconds: number): string {
	const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
	if (total <= 0) {
		return "";
	}
	if (total < 3600) {
		return `${Math.max(1, Math.floor(total / 60))} min`;
	}
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	if (hours < 10 && minutes > 0) {
		return `${hours} h ${minutes} min`;
	}
	return `${hours.toLocaleString("en-US")} h`;
}

const compact = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
	notation: "compact",
});
const plain = new Intl.NumberFormat("en-US");

/** A count: in full below 10,000, then "12.4K", "1.5M". */
export function formatCount(value: number): string {
	const whole = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
	return whole < 10_000 ? plain.format(whole) : compact.format(whole);
}

/** How full a level bar is, 0 to 1; a maxed bar is full. */
export function levelShare(bar: {
	maxed: boolean;
	xpForLevel: number;
	xpIntoLevel: number;
}): number {
	if (bar.maxed) {
		return 1;
	}
	return bar.xpForLevel > 0
		? Math.min(1, Math.max(0, bar.xpIntoLevel / bar.xpForLevel))
		: 0;
}

// ---------- Stats per class ----------

/** The counts that matter most for each class, best first. */
export const MAIN_STATS: Readonly<
	Record<MasteryClassId, readonly WeaponCounter[]>
> = {
	demoman: ["kills", "giants", "tankDamage", "crits"],
	engineer: ["kills", "giants", "busters", "tankDamage"],
	heavy: ["kills", "giants", "tankDamage", "busters"],
	medic: ["healing", "charges", "kills", "giants"],
	pyro: ["kills", "giants", "crits", "tankDamage"],
	scout: ["kills", "giants", "crits", "busters"],
	sniper: ["kills", "headshots", "giants", "busters"],
	soldier: ["kills", "giants", "tankDamage", "charges"],
	spy: ["backstabs", "kills", "giants", "busters"],
};

const STAT_LABELS: Readonly<Record<WeaponCounter, string>> = {
	allies: "Allies buffed",
	backstabs: "Backstabs",
	blocked: "Damage blocked",
	boosted: "Kills while active",
	busters: "Busters",
	charges: "Charges",
	clears: "Clears",
	covered: "Robots covered",
	crits: "Crit kills",
	giants: "Giants",
	headshots: "Headshots",
	healing: "Healing",
	kills: "Kills",
	repaired: "Repairs",
	saves: "Saves",
	sentryKills: "Sentry kills",
	tankDamage: "Tank damage",
	uses: "Uses",
	worn: "Kills carried",
	wornGiants: "Giants carried",
};

/** A count's name; "charges" are Übers for a Medic and banners for a Soldier. */
export function statLabel(counter: WeaponCounter, classId?: string): string {
	if (counter === "charges") {
		if (classId === "medic") {
			return "ÜberCharges";
		}
		if (classId === "soldier") {
			return "Banners";
		}
	}
	return STAT_LABELS[counter];
}

export interface StatCell {
	counter: WeaponCounter;
	label: string;
	value: number;
}

/** A class's main stats, as label and value. */
export function mainStats(entry: ClassLevelEntry): StatCell[] {
	return MAIN_STATS[entry.classId].map((counter) => ({
		counter,
		label: statLabel(counter, entry.classId),
		value: entry.stats[counter] ?? 0,
	}));
}

/** A weapon's counts above zero, in the counters' order. */
export function weaponCountCells(
	counts: WeaponCounts,
	classId?: string
): StatCell[] {
	return WEAPON_COUNTERS.filter((counter) => (counts[counter] ?? 0) > 0).map(
		(counter) => ({
			counter,
			label: statLabel(counter, classId),
			value: counts[counter] ?? 0,
		})
	);
}

// ---------- Sorting the class table ----------

export type ClassSort =
	| "giants"
	| "healing"
	| "kills"
	| "level"
	| "tankDamage"
	| "time";

export const CLASS_SORTS: readonly { id: ClassSort; label: string }[] = [
	{ id: "level", label: "Level" },
	{ id: "time", label: "Play time" },
	{ id: "kills", label: "Kills" },
	{ id: "giants", label: "Giants" },
	{ id: "tankDamage", label: "Tank damage" },
	{ id: "healing", label: "Healing" },
];

const CLASS_ORDER = new Map<string, number>(
	LEVEL_CLASSES.map((entry, index) => [entry.id, index])
);

function sortValue(entry: ClassLevelEntry, sort: ClassSort): number {
	switch (sort) {
		case "level":
			return entry.totalXp;
		case "time":
			return entry.seconds;
		default:
			return entry.stats[sort] ?? 0;
	}
}

/** The classes, highest first by the chosen column; ties in TF2's order. */
export function sortClasses(
	classes: readonly ClassLevelEntry[],
	sort: ClassSort,
	ascending = false
): ClassLevelEntry[] {
	return classes.toSorted((a, b) => {
		const diff = sortValue(b, sort) - sortValue(a, sort);
		const ordered = ascending ? -diff : diff;
		return (
			ordered ||
			b.totalXp - a.totalXp ||
			(CLASS_ORDER.get(a.classId) ?? 0) - (CLASS_ORDER.get(b.classId) ?? 0)
		);
	});
}

/** All classes' time played. */
export function totalSeconds(answer: LevelsAnswer | null): number {
	return (answer?.classes ?? []).reduce((sum, entry) => sum + entry.seconds, 0);
}

// ---------- Weapons ----------

/** A weapon nobody has counted yet: level 1, no ring. */
export function freshWeaponLevel(id: string): WeaponLevelEntry {
	return {
		counts: {},
		id,
		level: 1,
		maxed: false,
		ring: 0,
		strange: strangeRankName(0),
		strangeCount: 0,
		totalXp: 0,
		xpForLevel: LEVEL_DEFAULTS.weaponStepXp,
		xpIntoLevel: 0,
		xpToNext: LEVEL_DEFAULTS.weaponStepXp,
	};
}

/**
 * A weapon's level as one class carries it, or from any class that lists it
 * (the Shotgun is in several), else a fresh level 1.
 */
export function weaponLevelOf(
	answer: LevelsAnswer | null,
	classId: string,
	weaponId: string
): WeaponLevelEntry {
	const own = answer?.classes
		.find((entry) => entry.classId === classId)
		?.weapons.find((weapon) => weapon.id === weaponId);
	if (own) {
		return own;
	}
	for (const entry of answer?.classes ?? []) {
		const found = entry.weapons.find((weapon) => weapon.id === weaponId);
		if (found) {
			return found;
		}
	}
	return freshWeaponLevel(weaponId);
}

export type RingTone = "bronze" | "gold" | "silver";

/** The badge ring's metal: bronze at 10, silver at 20, gold at 30. */
export function ringTone(ring: number): RingTone | null {
	if (ring >= 30) {
		return "gold";
	}
	if (ring >= 20) {
		return "silver";
	}
	return ring >= 10 ? "bronze" : null;
}

/**
 * A class level's ring, on the same metals: its milestones (10, 25, 50)
 * read as the weapon rings 10, 20 and 30.
 */
export function classRing(level: number): number {
	const [first = 10, second = 25, top = 50] = LEVEL_DEFAULTS.classMilestones;
	if (level >= top) {
		return 30;
	}
	if (level >= second) {
		return 20;
	}
	return level >= first ? 10 : 0;
}

/**
 * A class's mastery rank (0 to 5) on the same metals, for the one badge on
 * its Loadout tile: bronze from the first rank, silver from the third, gold
 * once mastered.
 */
export function masteryRing(rank: number): number {
	if (rank >= 5) {
		return 30;
	}
	if (rank >= 3) {
		return 20;
	}
	return rank >= 1 ? 10 : 0;
}

/** "Gold ring", or "" without one. */
export function ringLabel(ring: number): string {
	const tone = ringTone(ring);
	return tone ? `${tone.charAt(0).toUpperCase()}${tone.slice(1)} ring` : "";
}

/** The weapon's name as TF2 writes a Strange: "Hale's Own Direct Hit". */
export function strangeWeaponName(entry: WeaponLevelEntry): string {
	const name = weaponById(entry.id)?.name ?? entry.id;
	const counted = entry.strangeCount > 0 || entry.totalXp > 0;
	return counted && entry.strange ? `${entry.strange} ${name}` : name;
}

// ---------- Prestige and stars ----------

/** "Prestige II · Rank 312", or "Rank 87" before the first prestige. */
export function prestigeLine(prestige: LevelsAnswer["prestige"]): string {
	const rank = `Rank ${prestige.rank.toLocaleString("en-US")}`;
	return prestige.title ? `${prestige.title} · ${rank}` : rank;
}

/** Stars to draw in a row: all of them up to `max`, then a count. */
export function starRow(
	stars: number,
	max = 10
): { drawn: number; more: number } {
	const whole = Math.max(0, Math.floor(stars));
	return { drawn: Math.min(whole, max), more: Math.max(0, whole - max) };
}
