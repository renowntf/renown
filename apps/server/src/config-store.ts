import type {
	AdminContractDefinition,
	RenownAdminConfig,
} from "@renown/game-data";
import {
	DEFAULT_ADMIN_CONFIG,
	withSeasonCommunityMaps,
	withWorkshopContracts,
} from "@renown/game-data";
import { Clock, Effect } from "effect";
import type { Db, Filter } from "mongodb";

import type { StoredRenownConfig } from "./domain";
import { adminConfigSchema } from "./admin-config-schema";
import { insertOnce } from "./lib/mongo-once";
import { orDefault } from "./lib/or-default";
import { readPlaylistOverrides } from "./playlist-rotation-store";
import { Database } from "./services/database";
import { seasonInForce, storedTunables } from "./tunables-store";

// The admin configuration in renown_game_config. A config that cannot be
// read or checked falls back to the defaults, so the portal still renders.
// Only the settings page reads it without that (readConfigToEdit): what it
// shows is what the next save writes.

const CONFIG = "renown_game_config";

/** A stored list, or the default list when the stored one is empty. */
function nonEmptyOr<A extends readonly unknown[], B>(stored: A, fallback: B) {
	return stored.length > 0 ? stored : fallback;
}

/** The stored config, or null when it does not pass its check. */
function checkedConfig(stored: StoredRenownConfig): RenownAdminConfig | null {
	const {
		_id: _ignoredId,
		seedVersion: _ignoredSeed,
		updatedAt: _ignoredAt,
		tunablesHistory: _ignoredHistory,
		tunables,
		bossOverrides,
		...config
	} = stored;
	const parsed = adminConfigSchema.safeParse(config);
	if (!parsed.success) {
		return null;
	}
	const data = parsed.data;
	const defaults = DEFAULT_ADMIN_CONFIG;
	// Checked on their own, so one that a newer build would refuse never costs
	// the rest of the config. A bad tunable value is left at its default.
	const tuned = storedTunables(tunables, bossOverrides);
	const enabledMapIds = nonEmptyOr(data.enabledMapIds, defaults.enabledMapIds);
	const enabledMissionIds = nonEmptyOr(
		data.enabledMissionIds,
		defaults.enabledMissionIds
	);
	return {
		...defaults,
		...data,
		// A Workshop mission that is switched on brings its contract, so game
		// servers track it and the sync check knows it.
		contracts: withWorkshopContracts<AdminContractDefinition>(
			nonEmptyOr(data.contracts, defaults.contracts),
			enabledMapIds,
			enabledMissionIds
		),
		enabledAotRouteIds: nonEmptyOr(
			data.enabledAotRouteIds,
			defaults.enabledAotRouteIds
		),
		enabledMapIds,
		enabledMissionIds,
		masteryContracts: nonEmptyOr(
			data.masteryContracts,
			defaults.masteryContracts
		),
		seasonContracts: nonEmptyOr(data.seasonContracts, defaults.seasonContracts),
		seasonPassRewards: nonEmptyOr(
			data.seasonPassRewards,
			defaults.seasonPassRewards
		),
		...tuned,
	};
}

/** The stored admin configuration, or the defaults when none is stored. */
export async function storedConfigOf(db: Db): Promise<RenownAdminConfig> {
	const stored = await db
		.collection<StoredRenownConfig>(CONFIG)
		.findOne({ _id: "current" });
	return (stored && checkedConfig(stored)) ?? DEFAULT_ADMIN_CONFIG;
}

/** The config with the community maps of the seasons so far in the pool. */
function withMaps(config: RenownAdminConfig, now: Date): RenownAdminConfig {
	return withSeasonCommunityMaps(config, seasonInForce(config, now), now);
}

const readStoredConfig = Effect.gen(function* () {
	const database = yield* Database;
	return yield* database.run(storedConfigOf);
}).pipe(orDefault(() => DEFAULT_ADMIN_CONFIG));

/**
 * The admin configuration, or the defaults when none is stored or readable,
 * with the community maps of the seasons so far in the pool
 * (season-community-maps.ts), and staff edits to single playlist windows
 * (playlist-rotation-store.ts), which the site and the game servers follow.
 */
export const readRenownConfig = Effect.gen(function* () {
	const now = new Date(yield* Clock.currentTimeMillis);
	const config = yield* readStoredConfig;
	const mapped = withMaps(config, now);
	const playlistOverrides = yield* readPlaylistOverrides(now);
	return Object.keys(playlistOverrides).length > 0
		? { ...mapped, playlistOverrides }
		: mapped;
});

/**
 * The config as the settings page edits it, with the time of its last write
 * as its version (null when none is stored). Null when the stored one does
 * not pass its check: defaults shown in its place would be saved over it.
 */
export const readConfigToEdit = Effect.gen(function* () {
	const now = new Date(yield* Clock.currentTimeMillis);
	const database = yield* Database;
	const stored = yield* database.run((db) =>
		db.collection<StoredRenownConfig>(CONFIG).findOne({ _id: "current" })
	);
	const config = stored ? checkedConfig(stored) : DEFAULT_ADMIN_CONFIG;
	if (!config) {
		yield* Effect.logWarning("The stored admin config does not pass its check");
		return null;
	}
	const at = stored?.updatedAt;
	return {
		config: withMaps(config, now),
		version: at instanceof Date ? at.toISOString() : null,
	};
});

/**
 * Saves the config over the version the page read, in one conditional write.
 * False when another save came first; nothing is written then.
 */
export async function saveConfigOver(
	db: Db,
	version: Date | null,
	config: Partial<Omit<RenownAdminConfig, "bossOverrides" | "tunables">>,
	at: Date
): Promise<boolean> {
	const configs = db.collection<StoredRenownConfig>(CONFIG);
	const fields = { ...config, updatedAt: at };
	const saved = await configs.updateOne(
		// A null version is also a stored config that carries no time.
		{ _id: "current", updatedAt: version } as Filter<StoredRenownConfig>,
		{ $set: fields }
	);
	if (saved.matchedCount === 1) {
		return true;
	}
	return version === null && (await insertOnce(configs, "current", fields));
}
