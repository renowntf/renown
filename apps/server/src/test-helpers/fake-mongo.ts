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
	createIndex(..._args: unknown[]): Promise<string>;
	find(filter: FakeMongoFilter): FakeMongoCursor;
	findOne(
		filter: FakeMongoFilter,
		_options?: unknown
	): Promise<FakeMongoDocument | undefined>;
	insertOne(document: FakeMongoDocument): Promise<{ insertedId: string }>;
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
		const actual = readPath(document, key);
		const operators = isRecord(expected) ? expected : undefined;
		if (!operators) {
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
			if (operator === "$ne") {
				return Array.isArray(actual)
					? !actual.some((entry) => sameValue(entry, operand))
					: !sameValue(actual, operand);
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
		if (!values.some((entry) => sameValue(entry, value))) {
			values.push(value);
		}
		writePath(document, key, values);
	}
}

function createCursor(
	source: readonly FakeMongoDocument[],
	filter: FakeMongoFilter
): FakeMongoCursor {
	let rows = source
		.filter((document) => matches(document, filter))
		.map(cloneDocument);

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
	return {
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
		find: (filter) => createCursor(documents, filter),
		findOne: async (filter) => {
			const found = documents.find((document) => matches(document, filter));
			return found ? cloneDocument(found) : undefined;
		},
		insertOne: async (document) => {
			documents.push(cloneDocument(document));
			return { insertedId: `${documents.length}` };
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
			return {
				matchedCount: shouldInsert ? 0 : 1,
				modifiedCount: 1,
				upsertedCount: shouldInsert ? 1 : 0,
			};
		},
	};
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
