import {
	type AdminContractDefinition,
	type CosmeticLoadout,
	type CosmeticsMeAnswer,
	cleanCosmeticLoadout,
	cosmeticItem,
	FREE_COSMETIC_IDS,
	isCosmeticSlot,
} from "@renown/game-data";
import type { Db } from "mongodb";
import { whole } from "./lib/stored-values";
import {
	COSMETIC_WALLETS,
	creditRewardGrantMetal,
	ensureWallet,
	readWallet,
	type StoredWallet,
	spendMetalOnItem,
} from "./metal-store";
import { type CosmeticRefusal, grantEarnedCosmetics } from "./cosmetics-earned";
import { contractMetalRates, creditSyncMetal } from "./cosmetics-metal";
export { grantEarnedCosmetics, RUN_SESSIONS } from "./cosmetics-earned";
export type { CosmeticRefusal } from "./cosmetics-earned";
export { contractMetalRates, creditSyncMetal } from "./cosmetics-metal";

// Cosmetics: what a merc owns and wears, bought with metal or earned in play.
// The catalog and the earn rules are in game-data cosmetics.ts; the wallet
// and the ledger are in metal-store.ts; the routes in routes/cosmetics.ts.
//
// - Buying is one conditional write (metal-store spendMetalOnItem).
// - Earned items are granted, never sold. Each earned item's rule is read
//   from what the API already keeps: class mastery ranks, Collector
//   milestones, achievement coins, completed contracts (season medals and
//   event contracts), reward grants (daily duty, birthdays), the recruitment
//   drive, career stats and levels, and cleared runs. One pass covers every
//   title feature. It runs on GET /me and on every server sync.
// - Free items are owned by everyone and never stored.
// - Equipping puts one owned (or free) item of the slot's kind in the slot.
//
// Public answers carry the equipped look only, never the balance or the
// owned list.

// Answers ------------------------------------------------------------------

/** The owned list as answered: stored items in the catalog, and every free one. */
export function ownedOf(wallet: StoredWallet | null): string[] {
	const owned = new Set<string>(FREE_COSMETIC_IDS);
	for (const id of wallet?.owned ?? []) {
		if (cosmeticItem(id)) {
			owned.add(id);
		}
	}
	return [...owned];
}

/** The equipped look, only items that exist, fit and are owned or free. */
export function lookOf(wallet: StoredWallet | null): CosmeticLoadout {
	const loadout = cleanCosmeticLoadout(wallet?.equipped);
	const owned = new Set(ownedOf(wallet));
	for (const slot of Object.keys(loadout) as (keyof CosmeticLoadout)[]) {
		const id = loadout[slot];
		if (!(id && owned.has(id))) {
			delete loadout[slot];
		}
	}
	return loadout;
}

export function meAnswer(
	steamId: string,
	wallet: StoredWallet | null
): CosmeticsMeAnswer {
	const owned = ownedOf(wallet);
	return {
		earnedTitles: owned.filter((id) => {
			const item = cosmeticItem(id);
			return item?.kind === "title" && item.source.kind === "earned";
		}),
		equipped: lookOf(wallet),
		metalScrap: whole(wallet?.metalScrap),
		owned,
		steamId,
	};
}

/**
 * The signed-in merc's cosmetics. Counts the metal reward grants and grants
 * the earned items first, so a new title shows without waiting for a sync.
 */
export async function readCosmeticsMe(
	db: Db,
	steamId: string,
	now: Date
): Promise<CosmeticsMeAnswer> {
	await creditRewardGrantMetal(db, steamId, now);
	await grantEarnedCosmetics(db, steamId, now);
	return meAnswer(steamId, await readWallet(db, steamId));
}

/** Many mercs' looks at once, for lists. Mercs with no wallet wear nothing. */
export async function readLooks(
	db: Db,
	steamIds: readonly string[]
): Promise<Record<string, CosmeticLoadout>> {
	const wallets =
		steamIds.length === 0
			? []
			: ((await db
					.collection<StoredWallet>(COSMETIC_WALLETS)
					.find({ _id: { $in: [...steamIds] } })
					.toArray()) as StoredWallet[]);
	const byId = new Map(wallets.map((wallet) => [wallet._id, wallet]));
	return Object.fromEntries(
		steamIds.map((id) => [id, lookOf(byId.get(id) ?? null)])
	);
}

// Buying and equipping -------------------------------------------------------

/** Buys a catalog item with metal. Null when bought. */
export async function buyCosmetic(
	db: Db,
	steamId: string,
	itemId: unknown,
	now: Date
): Promise<CosmeticRefusal | null> {
	const item = cosmeticItem(itemId);
	if (!item) {
		return { error: "No such item", status: 404 };
	}
	const wallet = await readWallet(db, steamId);
	if (wallet?.owned?.includes(item.id)) {
		return { error: "Already in your backpack", status: 409 };
	}
	if (item.source.kind === "earned") {
		return { error: "Earned in play, never sold", status: 403 };
	}
	if (item.source.kind === "free") {
		// Every merc owns it already; the answer shows it owned.
		return null;
	}
	if (item.consumable) {
		return { error: "Not in the catalog yet", status: 409 };
	}
	if (item.requires && !ownedOf(wallet).includes(item.requires)) {
		return { error: "Buy the item it upgrades first", status: 409 };
	}
	const refused = await spendMetalOnItem(
		db,
		steamId,
		{ id: item.id, name: item.name, scrap: item.source.scrap },
		now
	);
	if (refused === "owned") {
		return { error: "Already in your backpack", status: 409 };
	}
	if (refused === "poor") {
		return { error: "Not enough metal", status: 409 };
	}
	return null;
}

/** Puts an item in a slot, or empties the slot. Null when done. */
export async function equipCosmetic(
	db: Db,
	steamId: string,
	kind: unknown,
	itemId: unknown,
	now: Date
): Promise<CosmeticRefusal | null> {
	if (!isCosmeticSlot(kind)) {
		return { error: "No such slot", status: 400 };
	}
	await ensureWallet(db, steamId, now);
	const wallets = db.collection<StoredWallet>(COSMETIC_WALLETS);
	if (itemId === null || itemId === undefined || itemId === "") {
		await wallets.updateOne(
			{ _id: steamId },
			{ $set: { [`equipped.${kind}`]: null, updatedAt: now } }
		);
		return null;
	}
	const item = cosmeticItem(itemId);
	if (!item) {
		return { error: "No such item", status: 404 };
	}
	if (item.kind !== kind) {
		return { error: "That item does not go in this slot", status: 400 };
	}
	if (item.source.kind === "free") {
		await wallets.updateOne(
			{ _id: steamId },
			{ $set: { [`equipped.${kind}`]: item.id, updatedAt: now } }
		);
		return null;
	}
	if (item.source.kind === "earned") {
		// A title earned since the last read is granted before it is worn.
		const wallet = await readWallet(db, steamId);
		if (!wallet?.owned?.includes(item.id)) {
			await grantEarnedCosmetics(db, steamId, now);
		}
	}
	// Only while the item is owned, in the same write.
	const worn = await wallets.updateOne(
		{ _id: steamId, owned: item.id },
		{ $set: { [`equipped.${kind}`]: item.id, updatedAt: now } }
	);
	return worn.matchedCount > 0
		? null
		: { error: "Not in your backpack", status: 403 };
}

/** What a sync answer tells the game server about the merc's cosmetics. */
export interface CosmeticsSyncNews {
	/** The look to wear in game until the next sync. */
	equipped: CosmeticLoadout;
	/** Item ids earned with this sync. */
	granted: string[];
	/** Scrap this sync added to the merc's metal. */
	metalEarned: number;
}

/** The cosmetics part of a sync: metal earned, items granted, the look. */
export async function cosmeticsSyncNews(
	db: Db,
	sync: Parameters<typeof creditSyncMetal>[1],
	configured: readonly AdminContractDefinition[],
	seasonNumber: number,
	now: Date
): Promise<CosmeticsSyncNews> {
	if (!/^\d{17}$/.test(sync.steamId)) {
		return { equipped: {}, granted: [], metalEarned: 0 };
	}
	const metalEarned = await creditSyncMetal(
		db,
		sync,
		contractMetalRates(configured),
		seasonNumber,
		now
	);
	const granted = await grantEarnedCosmetics(db, sync.steamId, now);
	return {
		equipped: lookOf(await readWallet(db, sync.steamId)),
		granted,
		metalEarned,
	};
}
