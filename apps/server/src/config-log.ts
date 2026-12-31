import { randomUUID } from "node:crypto";
import type { StaffAction } from "@renown/game-data";
import type { Db } from "mongodb";
import { z } from "zod";

// Who saved the admin configuration, and when. In its own collection: the
// config's check is strict, and a field an older build does not know would
// make that build fall back to the defaults.
//
// A page gives each save an id of its own (`?save=` in the address). It is
// kept here with the time of the write, which is also the config's version.
// A page whose answer got lost asks with that id whether the config that is
// stored now is its own save. The values cannot tell: the config is filled in
// when it is read, and somebody else may have saved the same ones.

export const CONFIG_LOG = "renown_config_log";

interface StoredConfigSave {
	_id: string;
	at: Date;
	by: { id: string; name: string };
	/** The page's own id of this save; none from a page that sends none. */
	saveId?: string;
}

const saveIdSchema = z.uuid();

/** The id a page gave its save, or null when there is none to use. */
export function saveIdOf(value: string | undefined): string | null {
	return saveIdSchema.safeParse(value).data ?? null;
}

const saves = (db: Db) => db.collection<StoredConfigSave>(CONFIG_LOG);

export async function logConfigSave(
	db: Db,
	by: { id: string; name: string },
	at: Date,
	saveId: string | null
): Promise<void> {
	await saves(db).insertOne({
		_id: randomUUID(),
		at,
		by: { id: by.id, name: by.name },
		...(saveId ? { saveId } : {}),
	});
}

/** Whether the config of this version was written by the save with this id. */
export async function isConfigSave(
	db: Db,
	saveId: string,
	version: string
): Promise<boolean> {
	return Boolean(await saves(db).findOne({ at: new Date(version), saveId }));
}

/** The newest saves, for the Overview and the staff log. */
export async function readConfigMarks(
	db: Db,
	limit: number
): Promise<StaffAction[]> {
	const rows = await saves(db).find({}).sort({ at: -1 }).limit(limit).toArray();
	return rows.map((row) => ({
		at: row.at.toISOString(),
		by: row.by.name,
		id: row._id,
		label: "Saved the season settings",
		reason: "",
		target: null,
	}));
}
