import type { Db } from "mongodb";

import type { StoredServerProgress } from "./domain";
import { insertOnce } from "./lib/mongo-once";
import { addCounts } from "./progress-reads";

// A line for each sync that changed what a merc holds on a game server. The
// progress row keeps only the last inventory; this says what it was before,
// so a loss can be traced and put back. Lines are only ever added.

export const INVENTORY_LOG = "renown_inventory_log";
/** A line goes after this many days, so the log cannot fill the disk. */
export const INVENTORY_LOG_DAYS = 30;

type Inventory = StoredServerProgress["inventory"] | null;

interface InventoryChange {
	after: Inventory;
	at: Date;
	/** Null on the server's first report of the merc. */
	before: Inventory;
	sequence: number;
	serverId: string;
	steamId: string;
}

/** The counts an inventory holds, as the same text in any key order. */
function holdings(inventory: Inventory): string {
	return JSON.stringify(
		[inventory?.tokens, inventory?.spellTokens].map((counts) => {
			const held: Record<string, number> = {};
			addCounts(held, counts);
			return Object.entries(held).sort(([a], [b]) => (a < b ? -1 : 1));
		})
	);
}

/**
 * Logs a sync's inventory when its counts differ from those before, once per
 * snapshot. The id starts with the Steam ID, so a merc's lines are found by it.
 */
export async function logInventoryChange(
	db: Db,
	change: InventoryChange
): Promise<void> {
	if (holdings(change.before) === holdings(change.after)) {
		return;
	}
	await insertOnce(
		db.collection<InventoryChange & { _id: string }>(INVENTORY_LOG),
		`${change.steamId}:${change.serverId}:${change.sequence}`,
		change
	);
}
