// The taunt bar: eight slots, like TF2's own taunt loadout, and the victory
// pose. What a merc changed is kept as a TauntBarSave (use-taunt-bar.ts);
// these rules turn it into the slots on screen and make each change.

import { tauntFitsClass } from "./taunt-classes";
import {
	BY_ID,
	CLASS_TAUNT,
	LOBBY_TAUNTS,
	type LobbyTaunt,
	type Owned,
	ownedSet,
	ownsTaunt,
	TAUNT_SLOTS,
	tauntIn,
} from "./taunts";

/** What a merc changed on the bar: who stands where, and what was taken off. */
export interface TauntBarSave {
	/** Taunt ids taken off the bar: they stay off until put back. */
	off: readonly string[];
	/** A taunt id per slot; null is an empty slot. */
	slots: readonly (string | null)[];
	/** The taunt the merc plays by itself on a won end screen: their victory
	 * pose. None plays the class's own taunt. */
	victory?: string;
}

export const EMPTY_TAUNT_BAR: TauntBarSave = { off: [], slots: [] };

/** A save from the device or the API, with anything that is not ours dropped. */
export function cleanTauntBar(value: unknown): TauntBarSave {
	if (value === null || typeof value !== "object" || Array.isArray(value)) {
		return EMPTY_TAUNT_BAR;
	}
	const { off, slots, victory } = value as {
		off?: unknown;
		slots?: unknown;
		victory?: unknown;
	};
	const known = (id: unknown): id is string =>
		typeof id === "string" && BY_ID.has(id);
	return {
		off: Array.isArray(off) ? [...new Set(off.filter(known))] : [],
		slots: Array.isArray(slots)
			? slots.slice(0, TAUNT_SLOTS).map((id) => (known(id) ? id : null))
			: [],
		...(known(victory) ? { victory } : {}),
	};
}

/**
 * The taunt id in each of the eight slots for a merc who owns `owned`. Saved
 * places are kept; a taunt the merc owns that is neither placed nor taken
 * off (the free one, one just bought) takes the first empty slot, before one
 * saved for a taunt that is away (a TF2 backpack gone private). The merc's
 * class changes nothing here: a taunt of one class holds its place whatever
 * the merc plays (lobbyTauntSlots says what the bar shows).
 */
export function tauntBarIds(
	owned: Owned = [],
	save: TauntBarSave = EMPTY_TAUNT_BAR,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): readonly (string | null)[] {
	const has = ownedSet(owned);
	const mine = taunts.filter((taunt) => ownsTaunt(taunt, has));
	const placed = new Set<string>();
	const slots: (string | null)[] = Array.from(
		{ length: TAUNT_SLOTS },
		(_, slot) => {
			const id = save.slots[slot] ?? null;
			if (
				id === null ||
				placed.has(id) ||
				!mine.some((taunt) => taunt.id === id)
			) {
				return null;
			}
			placed.add(id);
			return id;
		}
	);
	for (const taunt of mine) {
		if (placed.has(taunt.id) || save.off.includes(taunt.id)) {
			continue;
		}
		const empty = slots.findIndex((id, at) => id === null && !save.slots[at]);
		const free = empty < 0 ? slots.indexOf(null) : empty;
		if (free < 0) {
			break;
		}
		slots[free] = taunt.id;
		placed.add(taunt.id);
	}
	return slots;
}

/**
 * The eight slots in order for a merc who owns `owned`, as the bar shows
 * them; null is empty. A taunt the merc's class (`classId`) cannot play
 * leaves its slot empty here. It keeps its place (tauntBarIds), so it is
 * back when the merc is that class again. No class shows every taunt.
 */
export function lobbyTauntSlots(
	owned: Owned = [],
	save: TauntBarSave = EMPTY_TAUNT_BAR,
	classId: string | null = null,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): readonly (LobbyTaunt | null)[] {
	return tauntBarIds(owned, save, taunts).map((id) => {
		const taunt = tauntIn(taunts, id);
		return taunt && tauntFitsClass(taunt, classId) ? taunt : null;
	});
}

/**
 * The slots the bar lists, each with its place (its number key is place + 1).
 * With a shop to fill them, empty slots show as places to add a taunt; with
 * none (the Catalog lists no taunt, or the end screen) only filled slots
 * show, so the bar never points at a shop that is not there (R-03).
 */
export function shownTauntSlots(
	slots: readonly (LobbyTaunt | null)[],
	canShop: boolean
): readonly { slot: number; taunt: LobbyTaunt | null }[] {
	const listed = slots.map((taunt, slot) => ({ slot, taunt }));
	return canShop ? listed : listed.filter((entry) => entry.taunt !== null);
}

/**
 * The places to save with `tauntId` in none: the taunts the bar shows (`ids`),
 * and the saved ones it cannot show now, which keep their slots. Those are
 * taunts from a TF2 backpack that is private for now, say.
 */
function placesWithout(
	ids: readonly (string | null)[],
	save: TauntBarSave,
	tauntId: string
): (string | null)[] {
	return Array.from({ length: TAUNT_SLOTS }, (_, at) => {
		const saved = save.slots[at] ?? null;
		const away =
			saved !== null &&
			saved !== tauntId &&
			!ids.includes(saved) &&
			save.slots.indexOf(saved) === at;
		const id = away ? saved : (ids[at] ?? null);
		return id === tauntId ? null : id;
	});
}

/**
 * The bar with a taunt put in a slot. The taunt that stood there moves to
 * the slot the new one came from, or comes off the bar if it came from none.
 */
export function withTauntAt(
	ids: readonly (string | null)[],
	save: TauntBarSave,
	tauntId: string,
	slot: number
): TauntBarSave {
	if (slot < 0 || slot >= TAUNT_SLOTS || !BY_ID.has(tauntId)) {
		return save;
	}
	const slots = placesWithout(ids, save, tauntId);
	const from = ids.indexOf(tauntId);
	const moved = ids[slot] ?? null;
	const off = new Set(save.off);
	off.delete(tauntId);
	if (moved !== null && from >= 0) {
		slots[from] = moved;
	} else if (moved !== null) {
		off.add(moved);
	}
	slots[slot] = tauntId;
	return { ...save, off: [...off], slots };
}

/** The bar with a taunt taken off: it stays off until it is put back. */
export function withoutTaunt(
	ids: readonly (string | null)[],
	save: TauntBarSave,
	tauntId: string
): TauntBarSave {
	return {
		...save,
		off: [...new Set([...save.off, tauntId])],
		slots: placesWithout(ids, save, tauntId),
	};
}

/**
 * The taunt a merc plays when a run is won, their victory pose: the one they
 * chose, while they own it, else their class's own taunt. It need not be on
 * the bar. A chosen taunt the merc's class (`classId`) cannot play gives way
 * to the class's own too; the choice is kept for the class it is for. No
 * class plays whatever was chosen.
 */
export function victoryTaunt(
	owned: Owned = [],
	save: TauntBarSave = EMPTY_TAUNT_BAR,
	classId: string | null = null,
	taunts: readonly LobbyTaunt[] = LOBBY_TAUNTS
): LobbyTaunt {
	const chosen = tauntIn(taunts, save.victory);
	return chosen && ownsTaunt(chosen, owned) && tauntFitsClass(chosen, classId)
		? chosen
		: CLASS_TAUNT;
}

/** The save with a taunt chosen as the victory pose; null goes back to the
 * class's own taunt. */
export function withVictory(
	save: TauntBarSave,
	tauntId: string | null
): TauntBarSave {
	const rest: TauntBarSave = { off: save.off, slots: save.slots };
	return tauntId && BY_ID.has(tauntId) ? { ...rest, victory: tauntId } : rest;
}

const SLOT_KEY = /^[1-8]$/;

/** The slot a key picks: "1" to "8", or null for any other key. */
export function tauntSlotOfKey(key: string): number | null {
	return SLOT_KEY.test(key) ? Number(key) - 1 : null;
}
