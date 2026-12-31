import type {
	FakeMongoCollection,
	FakeMongoDocument,
	FakeMongoFilter,
} from "./fake-mongo";

// Fake collections that behave like MongoDB where the fake does not: a
// unique _id, and a write that fails during an outage.

/** MongoDB refuses a second document with the same _id. */
export function refusingDuplicateIds<Collection extends FakeMongoCollection>(
	collection: Collection
): Collection {
	return {
		...collection,
		insertOne: async (document: FakeMongoDocument) => {
			if (await collection.findOne({ _id: document._id })) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
			return collection.insertOne(document);
		},
	};
}

/**
 * MongoDB's unique index on `keys`: an upsert that would add a second row
 * with the same ones fails. `rows` answers what the collection holds now.
 */
export function refusingDuplicateKeys(
	collection: FakeMongoCollection,
	keys: readonly string[],
	rows: () => readonly FakeMongoDocument[]
): FakeMongoCollection {
	return {
		...collection,
		updateOne: async (filter, update, options) => {
			const updated = await collection.updateOne(filter, update);
			if (updated.matchedCount > 0 || !options?.upsert) {
				return updated;
			}
			// No await between this look and the write: nothing gets between.
			if (rows().some((row) => keys.every((key) => row[key] === filter[key]))) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
			return await collection.updateOne(filter, update, options);
		},
	};
}

/** An `updateOne` fails while `isDown` answers true for it, as in an outage. */
export function failingUpdatesWhile(
	collection: FakeMongoCollection,
	isDown: (filter: FakeMongoFilter) => boolean
): FakeMongoCollection {
	return {
		...collection,
		updateOne: async (
			...args: Parameters<FakeMongoCollection["updateOne"]>
		) => {
			if (isDown(args[0])) {
				throw new Error("Example outage");
			}
			return await collection.updateOne(...args);
		},
	};
}
