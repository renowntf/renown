// Small readers for API answers and other input the rules did not make.
// Anything malformed reads as null or is dropped, never guessed.

/** Whether a value is one of a fixed list of texts. */
export function oneOf<T extends string>(
	values: readonly T[],
	value: unknown
): value is T {
	return (
		typeof value === "string" && (values as readonly string[]).includes(value)
	);
}

/** The entries of an array that parse; not an array reads as empty. */
export function parsedList<T>(
	value: unknown,
	parse: (entry: unknown) => T | null
): T[] {
	return Array.isArray(value)
		? value.flatMap((entry) => {
				const parsed = parse(entry);
				return parsed === null ? [] : [parsed];
			})
		: [];
}

/** A finite number cut to a whole number of at least 0, else null. */
export function nonNegativeInt(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: null;
}
