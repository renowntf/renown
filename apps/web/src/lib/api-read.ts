// Small readers for the API's JSON answers. Each screen's parser checks the
// shape it needs with these, so a field the API leaves out or sends wrong
// becomes null or a default instead of a crash.

/** A plain object, not null and not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A string with more than blanks in it, or null. */
export function filledText(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

/** Every item `parse` accepts; anything not an array is an empty list. */
export function parsedList<T>(
	value: unknown,
	parse: (item: unknown) => T | null
): T[] {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((item) => {
		const parsed = parse(item);
		return parsed === null ? [] : [parsed];
	});
}
