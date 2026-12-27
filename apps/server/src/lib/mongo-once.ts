import type {
	Collection,
	Document,
	Filter,
	UpdateFilter,
	UpdateResult,
} from "mongodb";

// Writes that must happen once per id, shared by every store: a report or
// grant sent twice, or two requests racing on the same new `_id`.

/** True for MongoDB's duplicate key error (code 11000). */
export function isDuplicateKey(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { code?: unknown }).code === 11_000
	);
}

/**
 * Runs an upsert, once more when it lost a race: two upserts of the same new
 * `_id` at once can fail with a duplicate key, and the second try updates.
 */
export async function upsertOnce<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch (error) {
		if (!isDuplicateKey(error)) {
			throw error;
		}
		return await write();
	}
}

/**
 * Writes `fields` under `_id` only when no document has that id yet. True
 * when this call wrote it, false when it was already there.
 */
export async function insertOnce<T extends Document>(
	collection: Collection<T>,
	_id: string,
	fields: Partial<Omit<T, "_id">>
): Promise<boolean> {
	const written = await upsertOnce(() =>
		collection.updateOne(
			{ _id } as Filter<T>,
			{ $setOnInsert: fields } as UpdateFilter<T>,
			{ upsert: true }
		)
	);
	return written.upsertedCount === 1;
}

/** The fields every stored reward handed out by announceOnce keeps. */
interface Announceable {
	_id: string;
	announcedAt: Date | null;
	announcedBy: string | null;
}

/** Who a reward is handed to: a merc, on the game server that pays it. */
export interface RewardTaker {
	/** The delivery the reward goes with, kept on its row so a delivery that
	 *  is cut short can put it back (payout-delivery.ts). */
	deliveryId?: string;
	/** Keep what is earned, but hand nothing out now. */
	hold?: boolean;
	serverId: string;
	steamId: string;
}

/** Any collection of such rewards: announceOnce only needs its updateOne. */
interface AnnounceTarget {
	updateOne(
		filter: Filter<Announceable>,
		update: UpdateFilter<Announceable>
	): Promise<UpdateResult<Announceable>>;
}

/**
 * Marks a stored reward as told to the merc, once: only the call that flips
 * `announcedAt` from null hands it out, so two game servers syncing the same
 * merc at once cannot both pay it. `extra` fields are set in the same write.
 */
export async function announceOnce(
	collection: AnnounceTarget,
	_id: string,
	now: Date,
	{ deliveryId, hold, serverId }: RewardTaker,
	extra: Record<string, unknown> = {}
): Promise<boolean> {
	if (hold) {
		return false;
	}
	const claimed = await collection.updateOne(
		{ _id, announcedAt: null },
		{
			$set: {
				announcedAt: now,
				announcedBy: serverId,
				...(deliveryId ? { deliveryId } : {}),
				...extra,
			},
		}
	);
	return claimed.modifiedCount === 1;
}

/**
 * Inserts `doc` and answers true, or false when its `_id` is taken (a report
 * sent twice). Any other error is thrown.
 */
export async function claimOnce<T extends Document>(
	collection: Collection<T>,
	doc: Parameters<Collection<T>["insertOne"]>[0]
): Promise<boolean> {
	try {
		await collection.insertOne(doc);
		return true;
	} catch (error) {
		if (isDuplicateKey(error)) {
			return false;
		}
		throw error;
	}
}
