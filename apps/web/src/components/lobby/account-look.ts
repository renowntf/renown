// The meeting of the two places a background choice is kept: the device, for
// a visitor with no account, and the merc's account, which follows them to
// every device. No markup and no storage here (account-look.test.ts);
// use-lobby-look.ts keeps the result.

import {
	type ArtSlot,
	canKeepArt,
	DEFAULT_ART,
	findArt,
	type MapClears,
} from "./lobby-art";

export const ART_SLOTS = ["lobby", "loading"] as const;

/** A key per slot; a slot with none shows the standard issue. */
export type ArtChoice = Partial<Record<ArtSlot, string>>;

/** What the account says about its backgrounds. */
export interface AccountLook {
	equipped: ArtChoice;
	/** The Catalog item ids of the merc's backpack. */
	owned: ReadonlySet<string>;
}

/**
 * The look once the account has answered: what is equipped there, in every
 * slot. A choice made on the device before it was kept on the account is
 * moved up once (`move`, for the equip call) when the account's slot is
 * empty. A choice the device only copied from the account is never moved: an
 * empty slot then means the merc took it off on another device.
 */
export function meetAccount({
	account,
	clears,
	copied,
	device,
}: {
	account: AccountLook;
	/** Null while the merc's cleared missions are still on their way: a map
	 * view is then moved too, and the API has the last word on it. */
	clears: MapClears | null;
	/** True when the device's choice is a copy of an account's. */
	copied: boolean;
	device: ArtChoice;
}): { look: ArtChoice; move: ArtChoice } {
	const look: ArtChoice = {};
	const move: ArtChoice = {};
	for (const slot of ART_SLOTS) {
		const worn = account.equipped[slot];
		const kept = device[slot];
		if (worn) {
			// A key the site no longer has shows the standard issue.
			look[slot] = findArt(slot, worn).key;
		} else if (kept && !copied) {
			const art = findArt(slot, kept);
			const allowed =
				canKeepArt(art, clears ?? new Map(), account.owned) ||
				(clears === null && art.source === "map");
			if (allowed && art.key !== DEFAULT_ART[slot]) {
				look[slot] = art.key;
				move[slot] = art.key;
			}
		}
	}
	return { look, move };
}
