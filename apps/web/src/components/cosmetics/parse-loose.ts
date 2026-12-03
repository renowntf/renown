// The loose readers under every cosmetics parser: they accept the likely
// spellings and wrappers of an answer, drop what they cannot read and never
// throw.

export type Loose = Record<string, unknown>;

/** A plain object, or null. */
export function record(value: unknown): Loose | null {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Loose)
		: null;
}

/** The first value that reads as text (a number counts), trimmed. */
export function text(...values: unknown[]): string | undefined {
	for (const value of values) {
		if (typeof value === "string" && value.trim() !== "") {
			return value.trim();
		}
		if (typeof value === "number" && Number.isFinite(value)) {
			return String(value);
		}
	}
}

/** A whole number of at least zero, from a number or numeric text. */
export function count(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) {
		return Math.max(0, Math.round(value));
	}
	if (typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value)) {
		return Math.max(0, Math.round(Number(value)));
	}
}

/** Looks inside the usual wrappers: `{ data }`, `{ me }`, `{ result }`. */
export function unwrap(value: unknown, ...keys: string[]): unknown {
	let current = value;
	for (let depth = 0; depth < 3; depth++) {
		const box = record(current);
		if (!box) {
			return current;
		}
		const key = [...keys, "data", "result"].find((name) => name in box);
		if (!key) {
			return current;
		}
		current = box[key];
	}
	return current;
}

/** "Burning Flames!" reads "burning-flames". */
export function slug(value: string): string {
	return value
		.toLowerCase()
		.replace(/['’.]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

/** The id of an item: a string, or the id field of an item object. */
export function itemIdOf(value: unknown): string | undefined {
	const box = record(value);
	return box ? text(box.itemId, box.id, box.item, box.slug) : text(value);
}

/** The kind field of a catalog entry, under the names it may come by. */
export function kindField(raw: Loose | null | undefined): unknown {
	return raw?.kind ?? raw?.type ?? raw?.slot ?? raw?.category;
}

/** The id of a catalog entry, under the names it may come by. */
export function entryIdOf(raw: Loose | null | undefined): string | undefined {
	return text(raw?.id, raw?.itemId, raw?._id, raw?.slug, raw?.key);
}
