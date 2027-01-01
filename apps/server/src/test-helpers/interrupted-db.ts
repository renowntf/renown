import type { Db } from "mongodb";

import type { FakeMongoClient, FakeMongoCollection } from "./fake-mongo";

type Write = "replaceOne" | "updateOne";

/**
 * The fake database for one request that is interrupted: right before its
 * `nth` updateOne (or replaceOne) on the collection `name`, `action` runs.
 * With `crash` the request ends there; another write there is one that got in
 * between.
 */
export function interruptedDb(
	database: FakeMongoClient,
	name: string,
	nth: number,
	action: () => unknown,
	write: Write = "updateOne"
): Db {
	let seen = 0;
	async function before(wanted: string, called: Write): Promise<void> {
		if (wanted === name && called === write) {
			seen += 1;
			if (seen === nth) {
				await action();
			}
		}
	}
	const collection = (wanted: string): FakeMongoCollection => {
		const plain = database.collection(wanted);
		return {
			...plain,
			replaceOne: async (
				...args: Parameters<FakeMongoCollection["replaceOne"]>
			) => {
				await before(wanted, "replaceOne");
				return await plain.replaceOne(...args);
			},
			updateOne: async (
				...args: Parameters<FakeMongoCollection["updateOne"]>
			) => {
				await before(wanted, "updateOne");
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
