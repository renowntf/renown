// The progress of the items whose steps changed (#64). Shields, jars,
// lunchboxes, watches and the rest were once mastered by the robots destroyed
// with them in the loadout; their steps now count the job each item does. What
// a merc earned under the older rules stays theirs: every older step done is
// done, and an older step half done is half done on the new one. The older
// Strange count stays too.
//
// The API works this out once per merc, from the counts and the ranks paid
// so far, and keeps it next to the counts (weapon-mastery-store.ts). The
// counts themselves stay what the game server counted.

import type { WeaponCounter, WeaponCounts } from "./weapon-counters";
import type { WeaponCountsById } from "./weapon-progress";
import type { WeaponMasteryDefinition } from "./weapon-steps";

/** What one item's older rules earned, in the counts of its new steps. */
export interface WeaponCarriedEntry {
	/** The rank the merc has whatever the goals say (weapon-kept.ts). */
	rank?: number;
	/** Added to the count of each of the five steps. */
	steps: readonly number[];
	/** Added to the Strange count. */
	strange: number;
}

/** By weapon id; items that earned nothing are left out. */
export type WeaponCarried = Readonly<Record<string, WeaponCarriedEntry>>;

interface OldRules {
	/** The count the Strange rank was read from. */
	strange: WeaponCounter;
	/** The older five steps, or two sets: the better of each step counts. */
	tracks: readonly (readonly (readonly [WeaponCounter, number])[])[];
}

const WORN_STEPS = [
	["worn", 100],
	["worn", 500],
	["wornGiants", 25],
	["clears", 15],
	["worn", 4000],
] as const;

const BLOWN_STEPS = [
	["charges", 10],
	["charges", 50],
	["clears", 5],
	["charges", 250],
	["charges", 1000],
] as const;

const WORN: OldRules = { strange: "worn", tracks: [WORN_STEPS] };
// A banner counted robots first, then the times it was blown.
const BANNER: OldRules = {
	strange: "charges",
	tracks: [WORN_STEPS, BLOWN_STEPS],
};

const OLD_RULES: ReadonlyMap<string, OldRules> = new Map([
	...["battalions-backup", "buff-banner", "concheror"].map(
		(id) => [id, BANNER] as const
	),
	...[
		"ali-babas-wee-booties",
		"base-jumper",
		"bonk-atomic-punch",
		"buffalo-steak-sandvich",
		"chargin-targe",
		"cloak-and-dagger",
		"construction-pda",
		"cozy-camper",
		"crit-a-cola",
		"dalokohs-bar",
		"darwins-danger-shield",
		"dead-ringer",
		"eureka-effect",
		"gas-passer",
		"gloves-of-running-urgently",
		"gunboats",
		"gunslinger",
		"invis-watch",
		"jag",
		"jarate",
		"mad-milk",
		"mantreads",
		"razorback",
		"red-tape-recorder",
		"rocket-jumper",
		"sandvich",
		"sapper",
		"second-banana",
		"short-circuit",
		"southern-hospitality",
		"splendid-screen",
		"sticky-jumper",
		"thermal-thruster",
		"tide-turner",
		"wrangler",
		"wrench",
	].map((id) => [id, WORN] as const),
]);

/** The highest rank of each weapon in a list of paid keys ("weapon:id:3"). */
export function paidWeaponRanks(
	paid: readonly string[]
): ReadonlyMap<string, number> {
	const ranks = new Map<string, number>();
	for (const key of paid) {
		const [kind, id, rankText] = key.split(":");
		const rank = Number(rankText);
		if (kind === "weapon" && id && Number.isInteger(rank)) {
			ranks.set(id, Math.max(ranks.get(id) ?? 0, rank));
		}
	}
	return ranks;
}

/** One item's older progress, in the counts of its new steps. */
function carryWeapon(
	definition: WeaponMasteryDefinition,
	rules: OldRules,
	counts: WeaponCounts,
	paidRank: number
): WeaponCarriedEntry {
	const steps = definition.steps.map((step, index) => {
		let share = index < paidRank ? 1 : 0;
		for (const track of rules.tracks) {
			const old = track[index];
			if (old) {
				share = Math.max(share, Math.min(1, (counts[old[0]] ?? 0) / old[1]));
			}
		}
		// What the new count already holds is not carried twice.
		return Math.max(
			0,
			Math.round(share * step.goal) - (counts[step.counter] ?? 0)
		);
	});
	return {
		steps,
		strange: Math.max(
			0,
			(counts[rules.strange] ?? 0) - (counts[definition.strangeCounter] ?? 0)
		),
	};
}

/**
 * What a merc's items earned under the older rules. `paid` is every rank key
 * a game server paid: a rank that was paid is never taken back.
 */
export function carryWeapons(
	counts: WeaponCountsById,
	paid: readonly string[],
	definitionOf: (id: string) => WeaponMasteryDefinition | undefined
): WeaponCarried {
	const ranks = paidWeaponRanks(paid);
	const out: Record<string, WeaponCarriedEntry> = {};
	for (const [id, rules] of OLD_RULES) {
		const definition = definitionOf(id);
		const weaponCounts = counts[id];
		const paidRank = ranks.get(id) ?? 0;
		if (!(definition && (weaponCounts || paidRank > 0))) {
			continue;
		}
		const entry = carryWeapon(definition, rules, weaponCounts ?? {}, paidRank);
		if (entry.strange > 0 || entry.steps.some((step) => step > 0)) {
			out[id] = entry;
		}
	}
	return out;
}
