// Whether a collection holds a row a board reads: the one read every kind of
// the per-board gate (game-records.ts) and every picker answer
// (board-picks-store.ts) goes through, so they agree. A read that fails
// counts as no rows, and the board stays hidden.

import { Effect } from "effect";

import { orDefault } from "./lib/or-default";
import { Database } from "./services/database";

/** A collection and the rows of it a board reads. */
export interface RowSource {
	collection: string;
	filter: Readonly<Record<string, unknown>>;
}

/** True when the source holds at least one row: one _id, at most. */
export const rowsIn = Effect.fn("rowsIn")(
	function* (source: RowSource) {
		const database = yield* Database;
		const rows = yield* database.run((db) =>
			db
				.collection(source.collection)
				.find(source.filter, { projection: { _id: 1 } })
				.limit(1)
				.toArray()
		);
		return rows.length > 0;
	},
	orDefault(() => false)
);

/** True when any of the sources holds a row. */
export const rowsInAny = Effect.fn("rowsInAny")(function* (
	sources: readonly RowSource[]
) {
	const found = yield* Effect.all(sources.map(rowsIn), {
		concurrency: "unbounded",
	});
	return found.some(Boolean);
});
