import {
	DEFAULT_MATCHMAKING_SETTINGS,
	type MatchmakingSettings,
	readMatchmakingSettings,
} from "@renown/game-data";
import type { Db } from "mongodb";

// Each player's matchmaking settings (game-data matchmaking-settings.ts): the
// ping limit, the invite mode of the party they lead and whether they take
// invites. One small row per Steam ID, so a whole party is one read, as in
// player-class.ts. A player without a row has the defaults.

export const MATCHMAKING_SETTINGS = "renown_matchmaking_settings";

export interface StoredMatchmakingSettings extends MatchmakingSettings {
	_id: string;
	updatedAt: Date;
}

function collection(db: Db) {
	return db.collection<StoredMatchmakingSettings>(MATCHMAKING_SETTINGS);
}

/** The settings of many players at once; a player without a row is left out. */
export async function readSettingsOf(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, MatchmakingSettings>> {
	const settings = new Map<string, MatchmakingSettings>();
	if (steamIds.length === 0) {
		return settings;
	}
	const rows = await collection(db)
		.find({ _id: { $in: [...steamIds] } })
		.limit(steamIds.length)
		.toArray();
	for (const row of rows) {
		settings.set(row._id, readMatchmakingSettings(row));
	}
	return settings;
}

/** One player's settings, the defaults when they never saved any. */
export async function readSettings(
	db: Db,
	steamId: string
): Promise<MatchmakingSettings> {
	return (
		(await readSettingsOf(db, [steamId])).get(steamId) ??
		DEFAULT_MATCHMAKING_SETTINGS
	);
}

/**
 * Saves the settings a player changed and answers all of them. One write
 * that touches only those fields, so two pages saving at once keep each
 * other's changes. A field never saved has no value in the row and reads as
 * its default.
 */
export async function saveSettings(
	db: Db,
	steamId: string,
	changes: Partial<MatchmakingSettings>,
	at: Date
): Promise<MatchmakingSettings> {
	return readMatchmakingSettings(
		await collection(db).findOneAndUpdate(
			{ _id: steamId },
			{ $set: { ...changes, updatedAt: at } },
			{ returnDocument: "after", upsert: true }
		)
	);
}
