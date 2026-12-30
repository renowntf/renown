import {
	type AdminContractDefinition,
	australiumWeapon,
	type CosmeticLoadout,
	type CosmeticSlot,
	type CosmeticsMeAnswer,
	CUSTOM_TITLE_ID,
	cleanCosmeticLoadout,
	cleanWeaponSheens,
	cosmeticItem,
	FREE_COSMETIC_IDS,
	isCosmeticSlot,
	publicLook,
	silentNoisemaker,
	unsoldBackground,
} from "@renown/game-data";
import type { Db } from "mongodb";
import { spendBarsOnItem } from "./bar-spend";
import {
	COSMETIC_WALLETS,
	creditRewardGrantBars,
	ensureWallet,
	readWallet,
	type StoredWallet,
} from "./bar-store";
import { BARS_NOT_READY, barsReady } from "./bars-ready";
import { repairBirthdayCrate } from "./birthday-store";
import { contractBarRates, creditSyncBars } from "./cosmetics-bars";
import { type CosmeticRefusal, grantEarnedCosmetics } from "./cosmetics-earned";
import { missionsClearedOn } from "./cosmetics-map-views";
import { shownCustomTitle } from "./custom-title";
import { whole } from "./lib/stored-values";
import { readMyTaunts } from "./taunt-store";
export { contractBarRates, creditSyncBars } from "./cosmetics-bars";
export { grantEarnedCosmetics, RUN_SESSIONS } from "./cosmetics-earned";
export type { CosmeticRefusal } from "./cosmetics-earned";

// Cosmetics: what a merc owns and wears, bought with Australium bars or
// earned in play. The catalog and the earn rules are in game-data
// cosmetics.ts; the wallet and the ledger are in bar-store.ts; the routes in
// routes/cosmetics.ts.
//
// - Buying is one conditional write (bar-spend.ts spendBarsOnItem).
// - Earned items are granted, never sold. Each earned item's rule is read
//   from what the API already keeps: class mastery ranks, Collector
//   milestones, achievement coins, completed contracts (season medals and
//   event contracts), reward grants (daily duty, birthdays), the recruitment
//   drive, career stats and levels, and cleared runs. One pass covers every
//   title feature. It runs on GET /me and on every server sync.
// - Free items are owned by everyone and never stored.
// - Equipping puts one owned (or free) item of the slot's kind in the slot.
// - The lobby and loading slots also take a background that is never sold
//   (game-data lobby-backgrounds.ts): standard issue, or a map view once the
//   merc has cleared enough of the map (cosmetics-map-views.ts). It is never
//   in the owned list. An empty slot shows the site's default.
// - An Australium weapon has no slot: an owned one is worn until the merc
//   takes it off (weaponsOff), so a new one is gold without a visit here.
// - A sheen picked for one weapon is weapon-sheens-store.ts's.
// - The custom title is worn with the merc's own words on it (`titleText`,
//   custom-title-store.ts), and only while it has some.
//
// Public answers carry the equipped look only, never the balance or the
// owned list; a pose in them says by its id whether it moves (publicLookOf).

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

/**
 * The equipped look, only items that exist, fit and are owned or free. A
 * background that is never sold stays: its clears were read when it was
 * equipped, and clears never go down.
 */
export function lookOf(wallet: StoredWallet | null): CosmeticLoadout {
	const loadout = cleanCosmeticLoadout(wallet?.equipped);
	const owned = new Set(ownedOf(wallet));
	for (const slot of Object.keys(loadout) as CosmeticSlot[]) {
		const id = loadout[slot];
		if (!(id && (owned.has(id) || unsoldBackground(slot, id)))) {
			delete loadout[slot];
		}
	}
	if (loadout.title === CUSTOM_TITLE_ID) {
		const words = shownCustomTitle(wallet?.titleText);
		if (words) {
			loadout.titleText = words;
		} else {
			delete loadout.title;
		}
	}
	return loadout;
}

/** The equipped look as others see it: a pose whose animated upgrade the merc
 * owns answers the upgrade's id. */
export function publicLookOf(wallet: StoredWallet | null): CosmeticLoadout {
	return publicLook(lookOf(wallet), ownedOf(wallet));
}

/** The owned Australium weapons the merc took off. */
function weaponsOffOf(
	wallet: StoredWallet | null,
	owned: readonly string[]
): string[] {
	const off = new Set(wallet?.weaponsOff ?? []);
	return owned.filter((id) => off.has(id) && australiumWeapon(id));
}

/** The Australium weapons the merc wears: every owned one not taken off. */
export function wornWeaponsOf(wallet: StoredWallet | null): string[] {
	const owned = ownedOf(wallet);
	const off = new Set(weaponsOffOf(wallet, owned));
	return owned.filter((id) => australiumWeapon(id) && !off.has(id));
}

export function meAnswer(
	steamId: string,
	wallet: StoredWallet | null
): CosmeticsMeAnswer {
	const owned = ownedOf(wallet);
	return {
		bars: whole(wallet?.bars),
		earnedTitles: owned.filter((id) => {
			const item = cosmeticItem(id);
			return item?.kind === "title" && item.source.kind === "earned";
		}),
		equipped: lookOf(wallet),
		owned,
		steamId,
		titleText: shownCustomTitle(wallet?.titleText),
		weaponSheens: cleanWeaponSheens(wallet?.weaponSheens, owned),
		weaponsOff: weaponsOffOf(wallet, owned),
	};
}

/**
 * The signed-in merc's cosmetics. Gives what a birthday crate still owes,
 * counts the bar reward grants and grants the earned items first, so a new
 * title shows without waiting for a sync.
 * While the wallets are held (bars-ready.ts) it only reads, and a wallet the
 * migration has not moved yet shows the bars it will hold.
 */
export async function readCosmeticsMe(
	db: Db,
	steamId: string,
	now: Date
): Promise<CosmeticsMeAnswer> {
	if (!barsReady()) {
		// The old field the migration adds into `bars`.
		const wallet: (StoredWallet & { metalScrap?: unknown }) | null =
			await readWallet(db, steamId);
		return {
			...meAnswer(
				steamId,
				wallet && {
					...wallet,
					bars: whole(wallet.bars) + whole(wallet.metalScrap),
				}
			),
			...(await readMyTaunts(db, steamId)),
		};
	}
	await repairBirthdayCrate(db, steamId, now);
	await creditRewardGrantBars(db, steamId, now);
	await grantEarnedCosmetics(db, steamId, now);
	const [wallet, taunts] = await Promise.all([
		readWallet(db, steamId),
		readMyTaunts(db, steamId),
	]);
	return { ...meAnswer(steamId, wallet), ...taunts };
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
		steamIds.map((id) => [id, publicLookOf(byId.get(id) ?? null)])
	);
}

// Buying and equipping -------------------------------------------------------

/** Buys a catalog item with Australium bars. Null when bought. */
export async function buyCosmetic(
	db: Db,
	steamId: string,
	itemId: unknown,
	now: Date
): Promise<CosmeticRefusal | null> {
	if (!barsReady()) {
		return { error: BARS_NOT_READY, status: 503 };
	}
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
	if (silentNoisemaker(item)) {
		return {
			error: "Noise Makers are not for sale until they make a sound",
			status: 409,
		};
	}
	if (item.consumable) {
		return { error: "Not in the catalog yet", status: 409 };
	}
	if (item.requires && !ownedOf(wallet).includes(item.requires)) {
		return { error: "Buy the item it upgrades first", status: 409 };
	}
	const refused = await spendBarsOnItem(
		db,
		steamId,
		{ bars: item.source.bars, id: item.id, name: item.name },
		now
	);
	if (refused === "owned") {
		return { error: "Already in your backpack", status: 409 };
	}
	if (refused === "poor") {
		return { error: "Not enough Australium bars", status: 409 };
	}
	if (refused === "held") {
		return {
			error: "Some of your bars are in an open trade. Close it first.",
			status: 409,
		};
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
	// The Discord bot equips through here too, not only the route.
	if (!barsReady()) {
		return { error: BARS_NOT_READY, status: 503 };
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
	const background = unsoldBackground(kind, itemId);
	if (background && typeof itemId === "string") {
		if (
			background.kind === "clears" &&
			(await missionsClearedOn(db, steamId, background.map)) < background.step
		) {
			return { error: "Clear more missions on that map first", status: 403 };
		}
		await wallets.updateOne(
			{ _id: steamId },
			{ $set: { [`equipped.${kind}`]: itemId, updatedAt: now } }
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
	if (item.id === CUSTOM_TITLE_ID) {
		const wallet = await readWallet(db, steamId);
		if (
			wallet?.owned?.includes(item.id) &&
			!shownCustomTitle(wallet.titleText)
		) {
			return { error: "Write your title in the Loadout first", status: 409 };
		}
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

/**
 * Puts an owned Australium weapon on, or takes it off so the merc carries the
 * TF2 item as it is. Safe to repeat. Null when done.
 */
export async function wearCosmeticWeapon(
	db: Db,
	steamId: string,
	itemId: string,
	worn: boolean,
	now: Date
): Promise<CosmeticRefusal | null> {
	if (!barsReady()) {
		return { error: BARS_NOT_READY, status: 503 };
	}
	if (!australiumWeapon(itemId)) {
		return { error: "No such weapon", status: 404 };
	}
	await ensureWallet(db, steamId, now);
	const wallet = await readWallet(db, steamId);
	if (!wallet?.owned?.includes(itemId)) {
		// A weapon mastered since the last read is granted first.
		await grantEarnedCosmetics(db, steamId, now);
	}
	// Only while the weapon is owned, in the same write.
	const done = await db
		.collection<StoredWallet>(COSMETIC_WALLETS)
		.updateOne(
			{ _id: steamId, owned: itemId },
			worn
				? { $pull: { weaponsOff: itemId }, $set: { updatedAt: now } }
				: { $addToSet: { weaponsOff: itemId }, $set: { updatedAt: now } }
		);
	return done.matchedCount > 0
		? null
		: { error: "Not in your backpack", status: 403 };
}

/** What a sync answer tells the game server about the merc's cosmetics. */
export interface CosmeticsSyncNews {
	/** Australium bars this sync added to the merc's wallet. */
	barsEarned: number;
	/** The look to wear in game until the next sync. */
	equipped: CosmeticLoadout;
	/** Item ids earned with this sync. */
	granted: string[];
}

/** The cosmetics part of a sync: bars earned, items granted, the look. */
export async function cosmeticsSyncNews(
	db: Db,
	sync: Parameters<typeof creditSyncBars>[1],
	configured: readonly AdminContractDefinition[],
	seasonNumber: number,
	now: Date
): Promise<CosmeticsSyncNews> {
	if (!/^\d{17}$/.test(sync.steamId)) {
		return { barsEarned: 0, equipped: {}, granted: [] };
	}
	const barsEarned = await creditSyncBars(
		db,
		sync,
		contractBarRates(configured),
		seasonNumber,
		now
	);
	const granted = barsReady()
		? await grantEarnedCosmetics(db, sync.steamId, now)
		: [];
	return {
		barsEarned,
		equipped: lookOf(await readWallet(db, sync.steamId)),
		granted,
	};
}
