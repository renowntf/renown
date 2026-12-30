// How fake-mongo.ts compares two values of a document.
import { ObjectId } from "mongodb";

export function sameValue(actual: unknown, expected: unknown): boolean {
	if (actual instanceof Date && expected instanceof Date) {
		return actual.getTime() === expected.getTime();
	}
	// As in MongoDB, an ObjectId is never the same as its text.
	if (actual instanceof ObjectId && expected instanceof ObjectId) {
		return actual.equals(expected);
	}
	// As in MongoDB, null also matches a field that is not there.
	if (expected === null) {
		return actual === null || actual === undefined;
	}
	return actual === expected;
}

export function compareValues(
	actual: unknown,
	expected: unknown
): number | undefined {
	if (actual instanceof Date && expected instanceof Date) {
		return actual.getTime() - expected.getTime();
	}
	if (typeof actual === "number" && typeof expected === "number") {
		return actual - expected;
	}
	if (typeof actual === "string" && typeof expected === "string") {
		// As in MongoDB: by code, not by a language's alphabet.
		if (actual === expected) {
			return 0;
		}
		return actual < expected ? -1 : 1;
	}
}
