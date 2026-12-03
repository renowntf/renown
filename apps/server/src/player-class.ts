import { TF_CLASS_IDS, type TfClassId } from "@renown/game-data";
import type { Db } from "mongodb";

// The class a merc shows as in the squad lineup of a party and the lobby.
//
// Two things set it, and the newer one wins:
// - `played`: the class a game server last reported the merc on;
// - `picked`: the class the merc chose on the site.
//
// One small row per Steam ID, so a whole party is one read.

export const PLAYER_CLASSES = "renown_player_classes";

interface ClassMark {
	at: Date;
	classId: string;
}

export interface StoredPlayerClass {
	_id: string;
	picked?: ClassMark;
	played?: ClassMark;
}

function markOf(value: unknown): { at: number; classId: TfClassId } | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const { at, classId } = value as Partial<ClassMark>;
	return at instanceof Date &&
		typeof classId === "string" &&
		(TF_CLASS_IDS as readonly string[]).includes(classId)
		? { at: at.getTime(), classId: classId as TfClassId }
		: null;
}

/** The class a stored row stands for: the newer of picked and played. */
export function playerClassOf(
	row: StoredPlayerClass | null | undefined
): TfClassId | null {
	const picked = markOf(row?.picked);
	const played = markOf(row?.played);
	if (picked && played) {
		return played.at > picked.at ? played.classId : picked.classId;
	}
	return (picked ?? played)?.classId ?? null;
}

/** The classes of many mercs at once. A merc with none is left out. */
export async function readPlayerClasses(
	db: Db,
	steamIds: readonly string[]
): Promise<Map<string, TfClassId>> {
	const classes = new Map<string, TfClassId>();
	if (steamIds.length === 0) {
		return classes;
	}
	const rows = await db
		.collection<StoredPlayerClass>(PLAYER_CLASSES)
		.find({ _id: { $in: [...steamIds] } })
		.limit(steamIds.length)
		.toArray();
	for (const row of rows) {
		const classId = playerClassOf(row);
		if (classId) {
			classes.set(row._id, classId);
		}
	}
	return classes;
}

/**
 * Keeps the class a game server saw the merc on. An older report than the
 * one already kept changes nothing, so a late sync cannot turn a merc back.
 */
export async function recordPlayedClass(
	db: Db,
	steamId: string,
	classId: TfClassId,
	at: Date
): Promise<void> {
	const classes = db.collection<StoredPlayerClass>(PLAYER_CLASSES);
	const kept = await classes.findOne({ _id: steamId });
	const before = markOf(kept?.played);
	if (before && before.at >= at.getTime()) {
		return;
	}
	await classes.updateOne(
		{ _id: steamId },
		{ $set: { played: { at, classId } } },
		{ upsert: true }
	);
}

/** Keeps the class the merc chose on the site. */
export async function recordPickedClass(
	db: Db,
	steamId: string,
	classId: TfClassId,
	at: Date
): Promise<void> {
	await db
		.collection<StoredPlayerClass>(PLAYER_CLASSES)
		.updateOne(
			{ _id: steamId },
			{ $set: { picked: { at, classId } } },
			{ upsert: true }
		);
}
