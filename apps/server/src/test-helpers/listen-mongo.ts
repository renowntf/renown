import type {
	FakeMongoClient,
	FakeMongoCollection,
	FakeMongoDocument,
} from "./fake-mongo";

// The fake database hands out whole rows and keeps no indexes. A test that is
// about what the API asks for listens to it here: which finds and index builds
// were made, with rows that hold only the fields asked for, as MongoDB's do.

type Cursor = ReturnType<FakeMongoCollection["find"]>;

interface AskedFind {
	collection: string;
	/** The fields asked for, sorted, or null when the whole row was. */
	fields: string[] | null;
}

export interface Listening {
	/** The most finds of a collection that ran at the same time. */
	atOnce(collection: string): number;
	/** The finds of a collection, oldest first. */
	finds(collection: string): AskedFind[];
	/** The collection of each index build, oldest first. */
	indexes: string[];
	/** Puts the fake database back as it was. */
	stop(): void;
}

/** The fields a find's projection names, or null when it names none. */
function fieldsOf(options: unknown): string[] | null {
	const { projection = {} } = (options ?? {}) as {
		projection?: Record<string, unknown>;
	};
	const fields = Object.keys(projection).filter((key) => projection[key]);
	return fields.length > 0 ? fields.sort() : null;
}

/** The row with only these fields, and its _id. */
function onlyFields(
	row: FakeMongoDocument,
	fields: readonly string[] | null
): FakeMongoDocument {
	return fields
		? Object.fromEntries(
				Object.entries(row).filter(
					([key]) =>
						key === "_id" || fields.some((field) => field.split(".")[0] === key)
				)
			)
		: row;
}

export function listenTo(database: FakeMongoClient): Listening {
	const { collection: collectionOf } = database;
	const finds: AskedFind[] = [];
	const indexes: string[] = [];
	const running = new Map<string, number>();
	const most = new Map<string, number>();

	const heard = (
		cursor: Cursor,
		name: string,
		fields: string[] | null
	): Cursor => ({
		limit: (count) => heard(cursor.limit(count), name, fields),
		sort: (specification) => heard(cursor.sort(specification), name, fields),
		toArray: async () => {
			const now = (running.get(name) ?? 0) + 1;
			running.set(name, now);
			most.set(name, Math.max(most.get(name) ?? 0, now));
			// A real read takes a moment, in which another one can start.
			await new Promise((resolve) => setTimeout(resolve, 5));
			running.set(name, (running.get(name) ?? 1) - 1);
			const rows = await cursor.toArray();
			return rows.map((row) => onlyFields(row, fields));
		},
	});

	database.collection = (name) => {
		const collection = collectionOf(name);
		return {
			...collection,
			createIndex: (...args) => {
				indexes.push(name);
				return collection.createIndex(...args);
			},
			find: (filter, options?: unknown) => {
				const fields = fieldsOf(options);
				finds.push({ collection: name, fields });
				return heard(collection.find(filter), name, fields);
			},
		};
	};

	return {
		atOnce: (name) => most.get(name) ?? 0,
		finds: (name) => finds.filter((find) => find.collection === name),
		indexes,
		stop: () => {
			database.collection = collectionOf;
		},
	};
}
