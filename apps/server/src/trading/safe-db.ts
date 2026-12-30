import { type Collection, type Db, type Document, WriteConcern } from "mongodb";

// How everything that holds or moves goods is read and written, whatever the
// connection string says: read from the primary, and a write counts once
// most of the set has it in its journal. A step that was answered as done is
// still done after a failover.

const WRITTEN = new WriteConcern("majority", undefined, true);
const PAUSE_FROM = 3;
const PAUSE_STEP_MS = 5;
const PAUSE_MOST_MS = 100;

export function safeCollection<T extends Document>(
	db: Db,
	name: string
): Collection<T> {
	return db.collection<T>(name, {
		readPreference: "primary",
		writeConcern: WRITTEN,
	});
}

/** A short wait before a write is tried again: none for the first tries, then
 * longer, and never the same for two who want the same document. */
export async function pauseAfter(attempt: number): Promise<void> {
	if (attempt < PAUSE_FROM) {
		return;
	}
	const most = Math.min(PAUSE_MOST_MS, attempt * PAUSE_STEP_MS);
	await new Promise((resolve) => setTimeout(resolve, Math.random() * most));
}
