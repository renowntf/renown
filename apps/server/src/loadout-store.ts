import { Effect } from "effect";
import { z } from "zod";

import {
	classItemsSchema,
	type LoadoutClassId,
	type LoadoutSource,
	loadoutSourceSchema,
	sortByPosition,
	tfClassIdSchema,
	type WornItem,
} from "./loadout-schema";
import { Database } from "./services/database";

// The merc loadouts the API keeps, so a read never waits on Steam. One
// document per SteamID64 holds each class's items with where they were read
// ("game" or "steam") and when. A write replaces only the classes it carries:
// a game server's report of one class leaves the other eight as stored.

export const LOADOUT_COLLECTION = "renown_loadouts";

export type StoredClassLoadout = {
	items: WornItem[];
	seenAt: Date;
	source: LoadoutSource;
};

export type StoredLoadout = {
	classes?: Partial<Record<LoadoutClassId, StoredClassLoadout>>;
	firstSeenAt?: Date;
	/** When the merc last asked for a fresh read. */
	lastRefreshAt?: Date;
	/** When the last Steam read failed or timed out. */
	steamFailedAt?: Date;
	/** When Steam last answered for this merc. */
	steamFetchedAt?: Date;
	steamId: string;
	/** True when Steam's last answer said the backpack is private. */
	steamPrivate?: boolean;
};

/** The stored loadout as an answer shows it. */
export type LoadoutView = {
	classes: Partial<Record<LoadoutClassId, WornItem[]>>;
	/** The newest class write, ISO time. */
	fetchedAt: string;
	/** Where the newest class write came from. */
	source: LoadoutSource;
};

// A stored class is read back through this, so a document an older build or
// a hand edit broke is skipped instead of answered.
const storedClassLoadoutSchema = z.object({
	items: classItemsSchema,
	seenAt: z.date(),
	source: loadoutSourceSchema,
});

/**
 * Writes the given classes for one merc, each with its source and the time
 * it was seen. Classes not given keep what is stored.
 */
export const mergeClassLoadouts = Effect.fn("mergeClassLoadouts")(function* (
	steamId: string,
	classes: Partial<Record<LoadoutClassId, readonly WornItem[]>>,
	source: LoadoutSource,
	seenAt: Date
) {
	const database = yield* Database;
	const set: Record<string, StoredClassLoadout> = {};
	for (const classId of tfClassIdSchema.options) {
		const items = classes[classId];
		if (items) {
			set[`classes.${classId}`] = {
				items: sortByPosition(items),
				seenAt,
				source,
			};
		}
	}
	if (Object.keys(set).length === 0) {
		return;
	}
	yield* database.run(async (db) => {
		const collection = db.collection(LOADOUT_COLLECTION);
		await collection.createIndex({ steamId: 1 }, { unique: true });
		await collection.updateOne(
			{ steamId },
			{ $set: set, $setOnInsert: { firstSeenAt: seenAt } },
			{ upsert: true }
		);
	});
});

/** The stored loadout of one merc, or null when none is stored. */
export const readStoredLoadout = Effect.fn("readStoredLoadout")(function* (
	steamId: string
) {
	const database = yield* Database;
	const stored = yield* database.run((db) =>
		db
			.collection<StoredLoadout>(LOADOUT_COLLECTION)
			.findOne({ steamId }, { projection: { _id: 0 } })
	);
	return stored ?? null;
});

/**
 * The stored classes from the given sources, with the time and source of the
 * newest of them. Undefined when none is stored.
 */
export function loadoutView(
	stored: StoredLoadout | null,
	sources: readonly LoadoutSource[] = loadoutSourceSchema.options
): LoadoutView | undefined {
	const classes: Partial<Record<LoadoutClassId, WornItem[]>> = {};
	let newest: StoredClassLoadout | undefined;
	for (const classId of tfClassIdSchema.options) {
		const parsed = storedClassLoadoutSchema.safeParse(
			stored?.classes?.[classId]
		);
		if (!(parsed.success && sources.includes(parsed.data.source))) {
			continue;
		}
		classes[classId] = sortByPosition(parsed.data.items);
		if (!newest || parsed.data.seenAt.getTime() > newest.seenAt.getTime()) {
			newest = parsed.data;
		}
	}
	return newest
		? {
				classes,
				fetchedAt: newest.seenAt.toISOString(),
				source: newest.source,
			}
		: undefined;
}
