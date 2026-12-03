// Weapon mastery on the site: reads the API's answer and picks what each
// screen shows. The rules (ranks, steps, titles) live in game-data
// weapon-mastery.ts; nothing here decides a rank, it only reads one.

import type {
	MasteryClassId,
	Tf2Weapon,
	Tf2WeaponSlot,
	WeaponStep,
} from "@renown/game-data";
import {
	strangeRankName,
	WEAPON_MASTERY,
	WEAPON_MILESTONES,
	WEAPON_RANKS,
	WEAPONS,
	weaponMasterTitle,
	weaponMasteryDefinition,
	weaponsOfClass,
} from "@renown/game-data";

export const TOP_RANK = WEAPON_RANKS.length;

/** Where the merc stands on one weapon, as the site keeps it. */
export interface WeaponStanding {
	goal: number;
	progress: number;
	rank: number;
	/** False when the API has nothing on this weapon yet. */
	seen: boolean;
	strange: string;
	strangeCount: number;
}

export interface WeaponMasteryAnswer {
	/** Held rank keys ("weapon:direct-hit:3"); empty on a public answer. */
	held: readonly string[];
	titles: readonly string[];
	weapons: ReadonlyMap<string, WeaponStanding>;
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

function strings(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === "string")
		: [];
}

/**
 * Reads `{ weapons, held?, titles }` from either weapons route; null when the
 * answer is not one. Unknown weapons are dropped, and the rank, goal and
 * progress are kept inside what the rules allow.
 */
export function parseWeaponMastery(value: unknown): WeaponMasteryAnswer | null {
	if (!(value && typeof value === "object" && "weapons" in value)) {
		return null;
	}
	const raw = (value as { weapons: unknown }).weapons;
	if (!(raw && typeof raw === "object" && !Array.isArray(raw))) {
		return null;
	}
	const weapons = new Map<string, WeaponStanding>();
	for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
		const definition = weaponMasteryDefinition(id);
		if (!(definition && entry && typeof entry === "object")) {
			continue;
		}
		const fields = entry as Record<string, unknown>;
		const rank = Math.min(TOP_RANK, whole(fields.rank));
		const step = definition.steps[rank];
		const goal = step ? whole(fields.goal) || step.goal : 0;
		const strangeCount = whole(fields.strangeCount);
		weapons.set(id, {
			goal,
			progress: Math.min(goal, whole(fields.progress)),
			rank,
			seen: true,
			strange:
				typeof fields.strange === "string" && fields.strange.trim()
					? fields.strange.trim()
					: strangeRankName(strangeCount),
			strangeCount,
		});
	}
	const { held, titles } = value as { held?: unknown; titles?: unknown };
	return { held: strings(held), titles: strings(titles), weapons };
}

/** The standing on a weapon, or a fresh one when the API has none. */
export function standingOf(
	answer: WeaponMasteryAnswer | null,
	weapon: Tf2Weapon
): WeaponStanding {
	const known = answer?.weapons.get(weapon.id);
	if (known) {
		return known;
	}
	return {
		goal: weaponMasteryDefinition(weapon.id)?.steps[0]?.goal ?? 0,
		progress: 0,
		rank: 0,
		seen: false,
		strange: "",
		strangeCount: 0,
	};
}

/** The weapon's name as TF2 writes a Strange: "Hale's Own Direct Hit". */
export function strangeName(
	weapon: Tf2Weapon,
	standing: WeaponStanding
): string {
	return standing.seen && standing.strange
		? `${standing.strange} ${weapon.name}`
		: weapon.name;
}

/** The step the merc is on, or undefined at Rank V. */
export function nextStep(
	weapon: Tf2Weapon,
	standing: WeaponStanding
): WeaponStep | undefined {
	return weaponMasteryDefinition(weapon.id)?.steps[standing.rank];
}

export function isMastered(standing: WeaponStanding): boolean {
	return standing.rank >= TOP_RANK;
}

// ---------- The Loadout: one class's weapons by slot ----------

const SLOT_ORDER: readonly Tf2WeaponSlot[] = [
	"primary",
	"secondary",
	"building",
	"melee",
	"pda",
	"pda2",
];

function slotLabel(slot: Tf2WeaponSlot, classId: MasteryClassId): string {
	switch (slot) {
		case "building":
			return "Sapper";
		case "pda":
			return "PDA";
		case "pda2":
			return classId === "spy" ? "Watch" : "PDA";
		default:
			return slot.charAt(0).toUpperCase() + slot.slice(1);
	}
}

export interface SlotGroup {
	label: string;
	slot: Tf2WeaponSlot;
	weapons: Tf2Weapon[];
}

/** A class's weapons in TF2's loadout order, by the slot that class uses. */
export function slotGroups(classId: MasteryClassId): SlotGroup[] {
	const groups = new Map<Tf2WeaponSlot, Tf2Weapon[]>();
	for (const weapon of weaponsOfClass(classId)) {
		const slot = weapon.classSlots[classId] ?? weapon.slot;
		groups.set(slot, [...(groups.get(slot) ?? []), weapon]);
	}
	return SLOT_ORDER.filter((slot) => groups.has(slot)).map((slot) => ({
		label: slotLabel(slot, classId),
		slot,
		weapons: groups.get(slot) ?? [],
	}));
}

/** How far a class's Quartermaster title is: weapons at Rank V of all. */
export function quartermasterOf(
	answer: WeaponMasteryAnswer | null,
	classId: MasteryClassId
): { mastered: number; total: number } {
	const all = weaponsOfClass(classId);
	return {
		mastered: all.filter((weapon) => isMastered(standingOf(answer, weapon)))
			.length,
		total: all.length,
	};
}

// ---------- Contracts: the steps closest to done ----------

export interface OpenStep {
	standing: WeaponStanding;
	step: WeaponStep;
	weapon: Tf2Weapon;
}

/**
 * The open steps closest to done, of one class or of all: the largest share
 * done first, then the higher rank. Weapons the merc has not touched fill
 * the list in roster order (stock first), so a new merc still gets steps.
 */
export function closestSteps(
	answer: WeaponMasteryAnswer | null,
	classId: MasteryClassId | null,
	limit = 6
): OpenStep[] {
	const pool = classId ? weaponsOfClass(classId) : [...WEAPONS];
	const open: (OpenStep & { order: number; share: number })[] = [];
	pool.forEach((weapon, order) => {
		const standing = standingOf(answer, weapon);
		const step = nextStep(weapon, standing);
		if (!step) {
			return;
		}
		open.push({
			order,
			share: step.goal > 0 ? standing.progress / step.goal : 0,
			standing,
			step,
			weapon,
		});
	});
	open.sort(
		(a, b) =>
			b.share - a.share ||
			b.standing.rank - a.standing.rank ||
			a.order - b.order
	);
	return open
		.slice(0, limit)
		.map(({ standing, step, weapon }) => ({ standing, step, weapon }));
}

export function masteredCount(answer: WeaponMasteryAnswer | null): number {
	let count = 0;
	for (const standing of answer?.weapons.values() ?? []) {
		if (isMastered(standing)) {
			count += 1;
		}
	}
	return count;
}

/** The next count-of-mastered title, or null when all are held. */
export function nextMilestone(mastered: number) {
	return (
		WEAPON_MILESTONES.find((milestone) => milestone.count > mastered) ?? null
	);
}

// ---------- The public shelf ----------

/** The merc's highest-ranked weapons: rank, then the Strange count. */
export function topWeapons(
	answer: WeaponMasteryAnswer | null,
	limit = 6
): { standing: WeaponStanding; weapon: Tf2Weapon }[] {
	const ranked: {
		order: number;
		standing: WeaponStanding;
		weapon: Tf2Weapon;
	}[] = [];
	WEAPON_MASTERY.forEach(({ weapon }, order) => {
		const standing = answer?.weapons.get(weapon.id);
		if (standing && standing.rank > 0) {
			ranked.push({ order, standing, weapon });
		}
	});
	ranked.sort(
		(a, b) =>
			b.standing.rank - a.standing.rank ||
			b.standing.strangeCount - a.standing.strangeCount ||
			a.order - b.order
	);
	return ranked
		.slice(0, limit)
		.map(({ standing, weapon }) => ({ standing, weapon }));
}

const MASTER_TITLES = new Set(WEAPONS.map(weaponMasterTitle));

/** Titles beyond one weapon's: Quartermasters and the mastered-count ones. */
export function wideTitles(titles: readonly string[]): string[] {
	return [...new Set(titles.filter((title) => !MASTER_TITLES.has(title)))];
}
