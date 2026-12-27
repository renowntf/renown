import type { Db } from "mongodb";

import type { FakeMongoClient, FakeMongoCollection } from "./fake-mongo";

/**
 * The fake database for one request that is interrupted: right before its
 * `nth` updateOne on the collection `name`, `action` runs. With `crash` the
 * request ends there; another write there is one that got in between.
 */
export function interruptedDb(
	database: FakeMongoClient,
	name: string,
	nth: number,
	action: () => unknown
): Db {
	let seen = 0;
	const collection = (wanted: string): FakeMongoCollection => {
		const plain = database.collection(wanted);
		return {
			...plain,
			updateOne: async (
				...args: Parameters<FakeMongoCollection["updateOne"]>
			) => {
				if (wanted === name) {
					seen += 1;
					if (seen === nth) {
						await action();
					}
				}
				return await plain.updateOne(...args);
			},
		};
	};
	return { collection } as unknown as Db;
}

/** Ends the request, as a crash or a lost connection does. */
export function crash(): never {
	throw new Error("Example crash");
}
