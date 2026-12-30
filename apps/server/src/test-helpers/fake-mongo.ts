export type FakeMongoDocument = Record<string, unknown>;
export type FakeMongoFilter = Readonly<Record<string, unknown>>;

type FakeMongoUpdate = Readonly<Record<string, unknown>>;
type FakeMongoUpdateOptions = Readonly<{ upsert?: boolean }>;

type FakeMongoCursor = {
	toArray(): Promise<FakeMongoDocument[]>;
	limit(count: number): FakeMongoCursor;
	sort(specification: Readonly<Record<string, 1 | -1>>): FakeMongoCursor;
};

export type FakeMongoCollection = {
	countDocuments(filter: FakeMongoFilter): Promise<number>;
	createIndex(..._args: unknown[]): Promise<string>;
	deleteOne(filter: FakeMongoFilter): Promise<{ deletedCount: number }>;
	deleteMany(filter: FakeMongoFilter): Promise<{ deletedCount: number }>;
	/** The different values of one field among the matching documents. */
	distinct(key: string, filter?: FakeMongoFilter): Promise<unknown[]>;
	estimatedDocumentCount(): Promise<number>;
	find(filter: FakeMongoFilter): FakeMongoCursor;
	findOne(
		filter: FakeMongoFilter,
		_options?: unknown
	): Promise<FakeMongoDocument | undefined>;
	/** Always answers with the document after the update. */
	findOneAndUpdate(
		filter: FakeMongoFilter,
		update: FakeMongoUpdate,
		options?: FakeMongoUpdateOptions
	): Promise<FakeMongoDocument | null>;
	insertOne(document: FakeMongoDocument): Promise<{ insertedId: string }>;
	insertMany(
		documents: readonly FakeMongoDocument[]
	): Promise<{ insertedCount: number }>;
	replaceOne(
		filter: FakeMongoFilter,
		replacement: FakeMongoDocument,
		options?: FakeMongoUpdateOptions
	): Promise<{
		matchedCount: number;
		modifiedCount: number;
		upsertedCount: number;
	}>;
	updateOne(
		filter: FakeMongoFilter,
		update: FakeMongoUpdate,
		options?: FakeMongoUpdateOptions
	): Promise<{
		matchedCount: number;
		modifiedCount: number;
		upsertedCount: number;
	}>;
};

export type FakeMongoClient = {
	collection(name: string): FakeMongoCollection;
	clear(name?: string): void;
	documents(name: string): readonly FakeMongoDocument[];
	seed(name: string, documents: readonly FakeMongoDocument[]): void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRecord(
	value: unknown,
	key: string
): Record<string, unknown> | undefined {
	if (!isRecord(value)) {
		return;
	}
	const nested = value[key];
	return isRecord(nested) ? nested : undefined;
}

function readPath(value: FakeMongoDocument, path: string): unknown {
	let current: unknown = value;
	for (const segment of path.split(".")) {
		if (!isRecord(current)) {
			return;
		}
		current = current[segment];
	}
	return current;
}

function writePath(
	value: FakeMongoDocument,
	path: string,
	next: unknown
): void {
	const segments = path.split(".");
	const leaf = segments.pop();
	if (!leaf) {
		return;
	}
	let current = value;
	for (const segment of segments) {
		const child = current[segment];
		if (!isRecord(child)) {
			current[segment] = {};
		}
		current = current[segment] as Record<string, unknown>;
	}
	current[leaf] = next;
}

function sameValue(actual: unknown, expected: unknown): boolean {
	if (actual instanceof Date && expected instanceof Date) {
		return actual.getTime() === expected.getTime();
	}
	// As in MongoDB, null also matches a field that is not there.
	if (expected === null) {
		return actual === null || actual === undefined;
	}
	return actual === expected;
}

function compareValues(actual: unknown, expected: unknown): number | undefined {
	if (actual instanceof Date && expected instanceof Date) {
		return actual.getTime() - expected.getTime();
	}
	if (typeof actual === "number" && typeof expected === "number") {
		return actual - expected;
	}
	if (typeof actual === "string" && typeof expected === "string") {
		return actual.localeCompare(expected);
	}
}

function matches(
	document: FakeMongoDocument,
	filter: FakeMongoFilter
): boolean {
	return Object.entries(filter).every(([key, expected]) => {
		if (key === "$or") {
			return (expected as FakeMongoFilter[]).some((or) =>
				matches(document, or)
			);
		}
		const actual = readPath(document, key);
		if (expected instanceof RegExp) {
			return typeof actual === "string" && expected.test(actual);
		}
		// A date is a plain value, not a list of operators.
		const operators =
			isRecord(expected) && !(expected instanceof Date) ? expected : undefined;
		if (!operators) {
			// As in MongoDB, a plain value matches an array that holds it.
			if (Array.isArray(actual) && !Array.isArray(expected)) {
				return actual.some((entry) => sameValue(entry, expected));
			}
			return sameValue(actual, expected);
		}

		return Object.entries(operators).every(([operator, operand]) => {
			const comparison = compareValues(actual, operand);
			if (operator === "$gte") {
				return comparison !== undefined && comparison >= 0;
			}
			if (operator === "$gt") {
				return comparison !== undefined && comparison > 0;
			}
			if (operator === "$lte") {
				return comparison !== undefined && comparison <= 0;
			}
			if (operator === "$lt") {
				return comparison !== undefined && comparison < 0;
			}
			if (operator === "$in") {
				// As in MongoDB, an array also matches when one of its values is listed.
				return (
					Array.isArray(operand) &&
					operand.some(
						(entry) =>
							sameValue(actual, entry) ||
							(Array.isArray(actual) &&
								actual.some((value) => sameValue(value, entry)))
					)
				);
			}
			if (operator === "$nin") {
				return !matches(document, { [key]: { $in: operand } });
			}
			if (operator === "$ne") {
				return Array.isArray(actual)
					? !actual.some((entry) => sameValue(entry, operand))
					: !sameValue(actual, operand);
			}
			if (operator === "$elemMatch") {
				return (
					Array.isArray(actual) &&
					actual.some((entry) => matches(entry, operand as FakeMongoFilter))
				);
			}
			return sameValue(actual, expected);
		});
	});
}

function cloneDocument(document: FakeMongoDocument): FakeMongoDocument {
	return { ...document };
}

function applyFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	if (!fields) {
		return;
	}
	for (const [key, value] of Object.entries(fields)) {
		writePath(document, key, value);
	}
}

function incrementFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	if (!fields) {
		return;
	}
	for (const [key, value] of Object.entries(fields)) {
		if (typeof value !== "number") {
			continue;
		}
		const current = readPath(document, key);
		writePath(
			document,
			key,
			(typeof current === "number" ? current : 0) + value
		);
	}
}

function addToSetFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	if (!fields) {
		return;
	}
	for (const [key, value] of Object.entries(fields)) {
		const current = readPath(document, key);
		const values = Array.isArray(current) ? [...current] : [];
		const each = isRecord(value) && Array.isArray(value.$each);
		for (const added of each ? (value.$each as unknown[]) : [value]) {
			if (!values.some((entry) => sameValue(entry, added))) {
				values.push(added);
			}
		}
		writePath(document, key, values);
	}
}

/** $pull of one plain value, or of `$in` values, from an array field. */
function pullFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	if (!fields) {
		return;
	}
	for (const [key, value] of Object.entries(fields)) {
		const current = readPath(document, key);
		if (Array.isArray(current)) {
			const listed = isRecord(value) && Array.isArray(value.$in);
			const gone = listed ? (value.$in as unknown[]) : [value];
			writePath(
				document,
				key,
				current.filter((entry) => !gone.some((one) => sameValue(entry, one)))
			);
		}
	}
}

function createCursor(
	source: readonly FakeMongoDocument[],
	filter: FakeMongoFilter
): FakeMongoCursor {
	return createCursorFromRows(
		source.filter((document) => matches(document, filter))
	);
}

function createCursorFromRows(
	initialRows: readonly FakeMongoDocument[]
): FakeMongoCursor {
	let rows = initialRows.map(cloneDocument);
	return {
		limit: (count) => {
			rows = rows.slice(0, count);
			return createCursorFromRows(rows);
		},
		sort: (specification) => {
			const entries = Object.entries(specification);
			rows.sort((left, right) => {
				for (const [key, direction] of entries) {
					const comparison = compareValues(left[key], right[key]);
					if (comparison && comparison !== 0) {
						return comparison * direction;
					}
				}
				return 0;
			});
			return createCursorFromRows(rows);
		},
		toArray: async () => rows.map(cloneDocument),
	};
}

function createCollection(documents: FakeMongoDocument[]): FakeMongoCollection {
	const collection: FakeMongoCollection = {
		countDocuments: async (filter) =>
			documents.filter((document) => matches(document, filter)).length,
		createIndex: async (keys, options) => {
			// MongoDB refuses options on the built-in `_id` index, so the fake
			// refuses them too.
			if (
				isRecord(keys) &&
				Object.keys(keys).join() === "_id" &&
				isRecord(options) &&
				"unique" in options
			) {
				throw new Error(
					"The field 'unique' is not valid for an _id index specification"
				);
			}
			return "fake-index";
		},
		deleteMany: async (filter) => {
			let deletedCount = 0;
			for (let index = documents.length - 1; index >= 0; index--) {
				const document = documents[index];
				if (document && matches(document, filter)) {
					documents.splice(index, 1);
					deletedCount++;
				}
			}
			return { deletedCount };
		},
		deleteOne: async (filter) => {
			const index = documents.findIndex((document) =>
				matches(document, filter)
			);
			if (index === -1) {
				return { deletedCount: 0 };
			}
			documents.splice(index, 1);
			return { deletedCount: 1 };
		},
		distinct: async (key, filter = {}) => {
			const values: unknown[] = [];
			for (const document of documents) {
				if (!matches(document, filter)) {
					continue;
				}
				const value = readPath(document, key);
				if (
					value !== undefined &&
					!values.some((known) => sameValue(known, value))
				) {
					values.push(value);
				}
			}
			return values;
		},
		estimatedDocumentCount: async () => documents.length,
		find: (filter) => createCursor(documents, filter),
		findOne: async (filter, options) => {
			const sort = readRecord(options, "sort") as
				| Readonly<Record<string, 1 | -1>>
				| undefined;
			if (sort) {
				const [first] = await createCursor(documents, filter)
					.sort(sort)
					.limit(1)
					.toArray();
				return first;
			}
			const found = documents.find((document) => matches(document, filter));
			return found ? cloneDocument(found) : undefined;
		},
		findOneAndUpdate: async (filter, update, options) => {
			// The document is picked before the update, as in MongoDB, so an
			// update that changes a filtered field still returns it.
			const before = documents.find((document) => matches(document, filter));
			const result = await collection.updateOne(filter, update, options);
			if (result.matchedCount + result.upsertedCount === 0) {
				return null;
			}
			const found =
				before ?? (result.upsertedCount === 1 ? documents.at(-1) : undefined);
			return found ? cloneDocument(found) : null;
		},
		insertMany: async (inserted) => {
			documents.push(...inserted.map(cloneDocument));
			return { insertedCount: inserted.length };
		},
		insertOne: async (document) => {
			documents.push(cloneDocument(document));
			return { insertedId: `${documents.length}` };
		},
		replaceOne: async (filter, replacement, options) => {
			const index = documents.findIndex((document) =>
				matches(document, filter)
			);
			if (index === -1) {
				if (options?.upsert !== true) {
					return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
				}
				// Like MongoDB: an upsert without an _id takes it from the filter.
				const inserted = cloneDocument(replacement);
				if (inserted._id === undefined && !isRecord(filter._id)) {
					inserted._id = filter._id;
				}
				documents.push(inserted);
				return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
			}
			// Like MongoDB: a replacement keeps the _id of the document it replaces.
			const replaced = cloneDocument(replacement);
			replaced._id = documents[index]?._id;
			documents[index] = replaced;
			return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
		},
		updateOne: async (filter, update, options) => {
			let index = documents.findIndex((document) => matches(document, filter));
			const shouldInsert = index === -1 && options?.upsert === true;
			if (shouldInsert) {
				const seeded: FakeMongoDocument = {};
				for (const [key, value] of Object.entries(filter)) {
					if (!isRecord(value)) {
						seeded[key] = value;
					}
				}
				documents.push(seeded);
				index = documents.length - 1;
			}
			if (index === -1) {
				return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
			}
			const target = documents[index];
			if (!target) {
				return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
			}

			applyFields(target, readRecord(update, "$set"));
			if (shouldInsert) {
				applyFields(target, readRecord(update, "$setOnInsert"));
			}
			incrementFields(target, readRecord(update, "$inc"));
			addToSetFields(target, readRecord(update, "$addToSet"));
			pullFields(target, readRecord(update, "$pull"));
			return {
				matchedCount: shouldInsert ? 0 : 1,
				modifiedCount: 1,
				upsertedCount: shouldInsert ? 1 : 0,
			};
		},
	};
	return collection;
}

export function createFakeMongoClient(): FakeMongoClient {
	const collections = new Map<string, FakeMongoDocument[]>();

	function getDocuments(name: string): FakeMongoDocument[] {
		const existing = collections.get(name);
		if (existing) {
			return existing;
		}
		const created: FakeMongoDocument[] = [];
		collections.set(name, created);
		return created;
	}

	return {
		clear: (name) => {
			if (name) {
				getDocuments(name).length = 0;
				return;
			}
			for (const documents of collections.values()) {
				documents.length = 0;
			}
		},
		collection: (name) => createCollection(getDocuments(name)),
		documents: (name) => getDocuments(name).map(cloneDocument),
		seed: (name, documents) => {
			const target = getDocuments(name);
			target.length = 0;
			target.push(...documents.map(cloneDocument));
		},
	};
}
