// The ranks a merc holds, and the news of a new one.
//
// Held ranks are keys, like class mastery's: "weapon:direct-hit:3",
// "quartermaster:soldier", "arsenal:25" (25 weapons mastered). The API keeps
// every key it has paid, so a rank is paid once and kept.

import { CLASS_MASTERY, type MasteryClassId } from "./class-mastery";
import { weaponMasterTitle, weaponsOfClass } from "./weapon-mastery";
import type { WeaponMasterySnapshot } from "./weapon-progress";
import {
	QUARTERMASTER_XP,
	quartermasterTitle,
	WEAPON_MILESTONES,
	WEAPON_RANKS,
} from "./weapon-ranks";
import { WEAPON_MASTERY, weaponMasteryDefinition } from "./weapon-steps";

export function weaponRankKey(id: string, rank: number): string {
	return `weapon:${id}:${rank}`;
}

// The class names, from class mastery's tracks.
const CLASS_LABELS: Readonly<Partial<Record<MasteryClassId, string>>> =
	Object.fromEntries(CLASS_MASTERY.map((track) => [track.id, track.label]));

// In id order, so the Quartermaster keys come out in the same order always.
const CLASS_IDS = CLASS_MASTERY.map((track) => track.id).sort();

/** Every key a snapshot holds: each weapon rank, Quartermasters, milestones. */
export function weaponRanksHeld(snapshot: WeaponMasterySnapshot): string[] {
	const keys: string[] = [];
	const mastered = new Set<string>();
	for (const definition of WEAPON_MASTERY) {
		const rank = snapshot[definition.weapon.id]?.rank ?? 0;
		for (let r = 1; r <= rank; r++) {
			keys.push(weaponRankKey(definition.weapon.id, r));
		}
		if (rank >= WEAPON_RANKS.length) {
			mastered.add(definition.weapon.id);
		}
	}
	for (const classId of CLASS_IDS) {
		const all = weaponsOfClass(classId);
		if (all.length > 0 && all.every((weapon) => mastered.has(weapon.id))) {
			keys.push(`quartermaster:${classId}`);
		}
	}
	for (const milestone of WEAPON_MILESTONES) {
		if (mastered.size >= milestone.count) {
			keys.push(`arsenal:${milestone.count}`);
		}
	}
	return keys;
}

/** What a game server is told about a new rank, so it can pay and announce. */
export interface WeaponStrike {
	key: string;
	/** "Direct Hit III: Trusted", "Soldier Quartermaster", "Armorer". */
	name: string;
	/** The title it gives, or "" for ranks I to IV. */
	title: string;
	xp: number;
}

/** Most new ranks one report answer carries; the rest come with the next. */
export const WEAPON_NEWS_MAX = 8;

export function weaponStrike(key: string): WeaponStrike | null {
	const parts = key.split(":");
	if (parts[0] === "weapon" && parts.length === 3) {
		const definition = weaponMasteryDefinition(parts[1] as string);
		const rank = Number(parts[2]);
		const entry = WEAPON_RANKS[rank - 1];
		if (!(definition && entry && Number.isInteger(rank))) {
			return null;
		}
		return {
			key,
			name: `${definition.weapon.shortName} ${entry.numeral}: ${entry.name}`,
			title:
				rank === WEAPON_RANKS.length
					? weaponMasterTitle(definition.weapon)
					: "",
			xp: entry.xp,
		};
	}
	if (parts[0] === "quartermaster" && parts.length === 2) {
		const label = CLASS_LABELS[parts[1] as MasteryClassId];
		if (!label) {
			return null;
		}
		const title = quartermasterTitle(label);
		return { key, name: title, title, xp: QUARTERMASTER_XP };
	}
	if (parts[0] === "arsenal" && parts.length === 2) {
		const milestone = WEAPON_MILESTONES.find(
			(entry) => entry.count === Number(parts[1])
		);
		if (!milestone) {
			return null;
		}
		return {
			key,
			name: milestone.title,
			title: milestone.title,
			xp: milestone.xp,
		};
	}
	return null;
}

/** The titles a set of held keys gives. */
export function weaponTitles(keys: Iterable<string>): string[] {
	const titles: string[] = [];
	for (const key of keys) {
		const strike = weaponStrike(key);
		if (strike?.title) {
			titles.push(strike.title);
		}
	}
	return titles;
}
