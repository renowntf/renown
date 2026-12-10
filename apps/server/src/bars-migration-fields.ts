import type { Collection, Db, Document, ObjectId } from "mongodb";

// Field moves for the bars migration (bars-migration.ts). Each one is safe to
// run again: a document already moved no longer matches, and a write made
// between a read and its update makes the update miss, so nothing is lost.

/** The id a store wrote: its own string key, or the one Mongo made. */
export type StoredId = ObjectId | string;

/** A stored document, read by its id and its field names only. */
export interface StoredDoc extends Document {
	_id: StoredId;
}

/** Documents a step found to change, and how many this run changed. */
export interface StepCount {
	changed: number;
	found: number;
}

/** Tries on one document before it is left for the next run. */
const MOVE_TRIES = 10;

/** The ids of the documents that match, read before any of them changes. */
export async function idsOf(
	docs: Collection<StoredDoc>,
	filter: Document
): Promise<StoredId[]> {
	return docs
		.find(filter, { projection: { _id: 1 } })
		.map((doc) => doc._id)
		.toArray();
}

/** A filter on a field holding exactly what was read, missing included. */
export function sameAs(value: unknown): unknown {
	return value === undefined ? { $exists: false } : value;
}

/** A number as it was stored, or 0 for anything else. */
function storedNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * Moves one document's number from `from` into `to`: `$inc` the new field and
 * `$unset` the old one in one write, filtered on the exact value read. A
 * concurrent change (an old build still crediting) makes the write miss, and
 * the value is read again, so a credit is never lost or counted twice.
 */
async function moveOne(
	docs: Collection<StoredDoc>,
	id: StoredId,
	from: string,
	to: string
): Promise<boolean> {
	for (let attempt = 0; attempt < MOVE_TRIES; attempt++) {
		const doc = await docs.findOne({ _id: id }, { projection: { [from]: 1 } });
		if (!(doc && from in doc)) {
			return false;
		}
		const value: unknown = doc[from];
		const moved = await docs.updateOne(
			{ _id: id, [from]: value },
			{ $inc: { [to]: storedNumber(value) }, $unset: { [from]: "" } }
		);
		if (moved.modifiedCount === 1) {
			return true;
		}
	}
	return false;
}

/**
 * Moves a top-level number field (a balance or a running count) into its new
 * name on every document that still has it, adding to what the new field
 * already holds.
 */
export async function moveNumberField(
	db: Db,
	collection: string,
	from: string,
	to: string,
	dryRun: boolean
): Promise<StepCount> {
	const docs = db.collection<StoredDoc>(collection);
	const ids = await idsOf(docs, { [from]: { $exists: true } });
	let changed = 0;
	if (!dryRun) {
		for (const id of ids) {
			if (await moveOne(docs, id, from, to)) {
				changed++;
			}
		}
	}
	return { changed, found: ids.length };
}

/**
 * Renames a field written once (a receipt or a payout row) on every document
 * that has the old name and not the new one. `$rename` is one write per
 * document, so a document is never half moved.
 */
export async function renameField(
	db: Db,
	collection: string,
	from: string,
	to: string,
	dryRun: boolean
): Promise<StepCount> {
	const docs = db.collection<StoredDoc>(collection);
	const filter = { [from]: { $exists: true }, [to]: { $exists: false } };
	const found = await docs.countDocuments(filter);
	if (dryRun || found === 0) {
		return { changed: 0, found };
	}
	const renamed = await docs.updateMany(filter, { $rename: { [from]: to } });
	return { changed: renamed.modifiedCount, found };
}

/** Two counts as one. */
export function addCounts(a: StepCount, b: StepCount): StepCount {
	return { changed: a.changed + b.changed, found: a.found + b.found };
}
