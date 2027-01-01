import type { FakeMongoDocument } from "./fake-mongo";
import { compareValues, sameValue } from "./fake-mongo-values";

// The fields of a fake document (fake-mongo.ts): reading and writing a path,
// and what each update operator does to it.

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readRecord(
	value: unknown,
	key: string
): Record<string, unknown> | undefined {
	if (!isRecord(value)) {
		return;
	}
	const nested = value[key];
	return isRecord(nested) ? nested : undefined;
}

export function readPath(value: FakeMongoDocument, path: string): unknown {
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

/** $max: the field takes the value only when that is higher. */
function maxFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	for (const [key, value] of Object.entries(fields ?? {})) {
		const current = readPath(document, key);
		const order = compareValues(value, current);
		if (current === undefined || (order !== undefined && order > 0)) {
			writePath(document, key, value);
		}
	}
}

/** $push of one value, or of `$each` with a negative `$slice`. */
function pushFields(
	document: FakeMongoDocument,
	fields: Record<string, unknown> | undefined
): void {
	for (const [key, value] of Object.entries(fields ?? {})) {
		const current = readPath(document, key);
		const values = Array.isArray(current) ? [...current] : [];
		const each = isRecord(value) && Array.isArray(value.$each);
		values.push(...(each ? (value.$each as unknown[]) : [value]));
		const slice = isRecord(value) ? value.$slice : undefined;
		writePath(
			document,
			key,
			typeof slice === "number" ? values.slice(slice) : values
		);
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

/** Applies an update to a document; `inserted` when an upsert made it. */
export function applyUpdate(
	document: FakeMongoDocument,
	update: Readonly<Record<string, unknown>>,
	inserted: boolean
): void {
	applyFields(document, readRecord(update, "$set"));
	if (inserted) {
		applyFields(document, readRecord(update, "$setOnInsert"));
	}
	incrementFields(document, readRecord(update, "$inc"));
	maxFields(document, readRecord(update, "$max"));
	addToSetFields(document, readRecord(update, "$addToSet"));
	pushFields(document, readRecord(update, "$push"));
	pullFields(document, readRecord(update, "$pull"));
}
