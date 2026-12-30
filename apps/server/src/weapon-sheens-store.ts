import {
	carriesWeapon,
	cleanWeaponSheens,
	dressSheensOfClasses,
	isStockWeapon,
	sheenNumber,
	type TfLoadout,
	takesSheen,
	weaponById,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	COSMETIC_WALLETS,
	ensureWallet,
	readWallet,
	type StoredWallet,
} from "./bar-store";
import { BARS_NOT_READY, barsReady } from "./bars-ready";
import type { CosmeticRefusal } from "./cosmetics-earned";
import { lookOf, ownedOf } from "./cosmetics-store";
import { readLoadoutRecord } from "./tf-loadout-store";

// An owned killstreak sheen put on one of the merc's weapons (game-data
// weapon-sheens.ts has the rules). The wallet keeps the picks, so a sheen is
// checked and saved in one write: it goes through only while the merc owns
// the sheen. A pick costs nothing, and the same pick twice is the same as
// once.
//
// The merc's weapon is a stock one, or one TF2 shows them carrying: in the
// kept copy of their Steam backpack, or in what a game server last saw them
// wear (tf-loadout-store.ts). Taking a sheen off needs neither.

const NOT_CARRIED =
	"Equip that weapon in TF2 first, then refresh your Loadout.";

/** The sheens picked for single weapons, only owned ones. */
export function weaponSheensOf(
	wallet: StoredWallet | null
): Record<string, string> {
	return cleanWeaponSheens(wallet?.weaponSheens, ownedOf(wallet));
}

/** Whether TF2 shows the merc carrying this weapon on some class. */
async function carries(
	db: Db,
	steamId: string,
	weaponId: string
): Promise<boolean> {
	const { game, steam } = await readLoadoutRecord(db, steamId);
	const seen: TfLoadout["classes"] = {};
	for (const [classId, report] of Object.entries(game)) {
		seen[classId as keyof TfLoadout["classes"]] = report.items;
	}
	return (
		carriesWeapon(seen, weaponId) ||
		carriesWeapon(steam?.classes ?? {}, weaponId)
	);
}

/** Puts an owned sheen on one weapon, or with null takes it off. Null when
 * done. */
export async function setWeaponSheen(
	db: Db,
	steamId: string,
	weaponId: string,
	itemId: string | null,
	now: Date
): Promise<CosmeticRefusal | null> {
	if (!barsReady()) {
		return { error: BARS_NOT_READY, status: 503 };
	}
	const weapon = weaponById(weaponId);
	if (!weapon) {
		return { error: "No such weapon", status: 404 };
	}
	const field = `weaponSheens.${weapon.id}`;
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	if (itemId === null) {
		await wallets.updateOne(
			{ _id: steamId },
			{ $set: { [field]: null, updatedAt: now } }
		);
		return null;
	}
	if (!sheenNumber(itemId)) {
		return { error: "No such sheen", status: 404 };
	}
	if (!takesSheen(weapon)) {
		return { error: "That weapon cannot wear a sheen", status: 409 };
	}
	if (!(isStockWeapon(weapon) || (await carries(db, steamId, weapon.id)))) {
		return { error: NOT_CARRIED, status: 409 };
	}
	await ensureWallet(db, steamId, now);
	// Only while the sheen is owned, in the same write.
	const done = await wallets.updateOne(
		{ _id: steamId, owned: itemId },
		{ $set: { [field]: itemId, updatedAt: now } }
	);
	return done.matchedCount > 0
		? null
		: { error: "Not in your backpack", status: 403 };
}

/**
 * A merc's public loadout with their Renown sheens on, as the site's 3D merc
 * wears it. A private backpack stays as empty as it was.
 */
export async function withRenownSheens<Answer extends TfLoadout>(
	db: Db,
	steamId: string,
	answer: Answer
): Promise<Answer> {
	if (answer.private) {
		return answer;
	}
	const wallet = await readWallet(db, steamId);
	const weaponSheens = weaponSheensOf(wallet);
	const { sheen } = lookOf(wallet);
	return sheen || Object.keys(weaponSheens).length > 0
		? {
				...answer,
				classes: dressSheensOfClasses(answer.classes, { sheen, weaponSheens }),
			}
		: answer;
}
