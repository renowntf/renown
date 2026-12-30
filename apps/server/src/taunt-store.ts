import {
	cleanTauntBarChoice,
	hasTaunt,
	type TauntBarChoice,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { COSMETIC_WALLETS, type StoredWallet } from "./bar-store";
import { type StoredTfLoadout, TF_LOADOUTS } from "./tf-loadout-store";

// Which taunts a merc has, and where they put them (game-data
// cosmetics/taunts.ts). A merc has a taunt by its item in the wallet, or by
// TF2's own item for it in their TF2 backpack: the copy of the last Steam
// read says which (steam-loadout-cache.ts), so nothing here asks Steam. The
// taunt bar and the victory taunt are kept as the merc set them; a taunt they
// no longer have is only not played.

export const TAUNT_BARS = "renown_taunt_bars";

interface StoredTauntBar extends TauntBarChoice {
	_id: string;
	updatedAt: Date;
}

/** The taunt items in the backpack copy; a private backpack has none. */
function backpackTaunts(loadout: StoredTfLoadout | null | undefined): string[] {
	const steam = loadout?.steam;
	return steam && !steam.private && Array.isArray(steam.taunts)
		? steam.taunts.filter((id) => typeof id === "string")
		: [];
}

function itemsOf(
	wallet: StoredWallet | null | undefined,
	loadout: StoredTfLoadout | null | undefined
): ReadonlySet<string> {
	return new Set([...(wallet?.owned ?? []), ...backpackTaunts(loadout)]);
}

/** What the signed-in merc's cosmetics answer says about taunts. */
export async function readMyTaunts(
	db: Db,
	steamId: string
): Promise<{ steamTaunts?: string[]; tauntBar?: TauntBarChoice }> {
	const [loadout, stored] = await Promise.all([
		db
			.collection<StoredTfLoadout>(TF_LOADOUTS)
			.findOne({ _id: steamId }, { projection: { steam: 1 } }),
		db.collection<StoredTauntBar>(TAUNT_BARS).findOne({ _id: steamId }),
	]);
	const steamTaunts = backpackTaunts(loadout);
	const tauntBar = cleanTauntBarChoice(stored);
	return {
		...(steamTaunts.length > 0 ? { steamTaunts } : {}),
		...(tauntBar ? { tauntBar } : {}),
	};
}

/** Keeps where a merc put their taunts. */
export async function saveTauntBar(
	db: Db,
	steamId: string,
	bar: TauntBarChoice,
	now: Date
): Promise<void> {
	await db
		.collection<StoredTauntBar>(TAUNT_BARS)
		.replaceOne({ _id: steamId }, { ...bar, updatedAt: now }, { upsert: true });
}

/** Whether a merc has a taunt, by its id in the lobby's list. */
export async function mercHasTaunt(
	db: Db,
	steamId: string,
	tauntId: string
): Promise<boolean> {
	// The class's own taunt is free: nothing to read.
	if (hasTaunt(tauntId, new Set())) {
		return true;
	}
	const [wallet, loadout] = await Promise.all([
		db
			.collection<StoredWallet>(COSMETIC_WALLETS)
			.findOne({ _id: steamId }, { projection: { owned: 1 } }),
		db
			.collection<StoredTfLoadout>(TF_LOADOUTS)
			.findOne({ _id: steamId }, { projection: { steam: 1 } }),
	]);
	return hasTaunt(tauntId, itemsOf(wallet as StoredWallet | null, loadout));
}

/** The victory taunt of each merc who chose one and still has it. */
export async function readVictoryTaunts(
	db: Db,
	steamIds: readonly string[]
): Promise<Record<string, string>> {
	if (steamIds.length === 0) {
		return {};
	}
	const bars = await db
		.collection<StoredTauntBar>(TAUNT_BARS)
		.find({ _id: { $in: [...steamIds] } })
		.toArray();
	const chosen = bars.flatMap((bar) => {
		const victory = cleanTauntBarChoice(bar)?.victory;
		return victory ? [{ steamId: bar._id, victory }] : [];
	});
	if (chosen.length === 0) {
		return {};
	}
	const ids = chosen.map((choice) => choice.steamId);
	const [wallets, loadouts] = await Promise.all([
		db
			.collection<StoredWallet>(COSMETIC_WALLETS)
			.find({ _id: { $in: ids } })
			.toArray() as Promise<StoredWallet[]>,
		db
			.collection<StoredTfLoadout>(TF_LOADOUTS)
			.find({ _id: { $in: ids } })
			.toArray() as Promise<StoredTfLoadout[]>,
	]);
	const walletOf = new Map(wallets.map((wallet) => [wallet._id, wallet]));
	const loadoutOf = new Map(loadouts.map((loadout) => [loadout._id, loadout]));
	return Object.fromEntries(
		chosen
			.filter(({ steamId, victory }) =>
				hasTaunt(
					victory,
					itemsOf(walletOf.get(steamId), loadoutOf.get(steamId))
				)
			)
			.map(({ steamId, victory }) => [steamId, victory])
	);
}
