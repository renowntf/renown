import type { FakeMongoCollection, FakeMongoDocument } from "./fake-mongo";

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

/** Every `updateOne` fails while `isDown` answers true, as in an outage. */
export function failingUpdatesWhile(
	collection: FakeMongoCollection,
	isDown: () => boolean
): FakeMongoCollection {
	return {
		...collection,
		updateOne: async (
			...args: Parameters<FakeMongoCollection["updateOne"]>
		) => {
			if (isDown()) {
				throw new Error("Example outage");
			}
			return await collection.updateOne(...args);
		},
	};
}
