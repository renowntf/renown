import { randomUUID } from "node:crypto";
import type { StaffAction } from "@renown/game-data";
import type { Db } from "mongodb";

// Who saved the admin configuration, and when. In its own collection: the
// config's check is strict, and a field an older build does not know would
// make that build fall back to the defaults.

export const CONFIG_LOG = "renown_config_log";

interface StoredConfigSave {
	_id: string;
	at: Date;
	by: { id: string; name: string };
}

const saves = (db: Db) => db.collection<StoredConfigSave>(CONFIG_LOG);

export async function logConfigSave(
	db: Db,
	by: { id: string; name: string },
	at: Date
): Promise<void> {
	await saves(db).insertOne({
		_id: randomUUID(),
		at,
		by: { id: by.id, name: by.name },
	});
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
