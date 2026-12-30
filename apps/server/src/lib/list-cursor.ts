import type { Filter } from "mongodb";

// Long staff lists a page at a time. A page's `next` names its last row by
// its time and its id, and the page after starts behind that row, so nothing
// is missed when rows come or go between two reads.

/** The last row of a page. */
export interface ListCursor {
	at: Date;
	id: string;
}

const CURSOR = /^(\d{1,15})-(.{1,120})$/;

/** A page's `next` as the address gives it back; anything else is null. */
export function listCursorOf(value: string | undefined): ListCursor | null {
	const [, at, id] = CURSOR.exec(value ?? "") ?? [];
	return at && id ? { at: new Date(Number(at)), id } : null;
}

/** The rows behind the cursor in a list sorted by `field`, then by `_id`, the
 * same way both. Rows of the same moment go by their id. */
export function behindCursor<T>(
	field: string & keyof T,
	order: "newest first" | "oldest first",
	after: ListCursor | null
): Filter<T> {
	if (!after) {
		return {} as Filter<T>;
	}
	const op = order === "oldest first" ? "$gt" : "$lt";
	return {
		$or: [
			{ [field]: { [op]: after.at } },
			{ [field]: after.at, _id: { [op]: after.id } },
		],
	} as unknown as Filter<T>;
}

/** A page of a list that was read one row further than the page is long. */
export function listPageOf<T extends { _id: string }>(
	found: readonly T[],
	limit: number,
	timeOf: (row: T) => Date
): { next: string | null; rows: T[] } {
	const rows = found.slice(0, limit);
	const last = rows.at(-1);
	return {
		next:
			last && found.length > limit
				? `${timeOf(last).getTime()}-${last._id}`
				: null,
		rows,
	};
}
