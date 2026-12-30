import {
	type OwnPlayerMission,
	PLAYER_MISSION_LIMITS,
	type PlayerMission,
	playerMissionMissing,
	type SharedPlayerMission,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { Database } from "./services/database";

// The missions players make in the Mission workshop. One document per
// mission: the draft its maker works on, and `shared`, the copy its public
// page shows. A later save leaves that copy alone until the maker shares
// again. Every read of a draft names its owner, so no other account sees it.
//
// A save names the revision it changes. The same save sent twice changes
// nothing, and a save from an old tab is refused instead of writing over
// newer work.

export const PLAYER_MISSIONS = "renown_player_missions";

export interface StoredPlayerMission {
	/** Made by the editor (PLAYER_MISSION_ID), so a retried save is safe. */
	_id: string;
	createdAt: Date;
	mission: PlayerMission;
	/** The maker's account id. */
	owner: string;
	revision: number;
	shared: {
		at: Date;
		maker: SharedPlayerMission["maker"];
		mission: PlayerMission;
		revision: number;
	} | null;
	takenDown: {
		at: Date;
		by: { id: string; name: string };
		reason: string;
	} | null;
	updatedAt: Date;
}

export type SaveOutcome =
	| { kind: "changed" | "full" | "missing" }
	| { kind: "saved"; stored: StoredPlayerMission };

export type ShareOutcome =
	| { kind: "changed" | "missing" | "takenDown" }
	| { kind: "unfinished"; missing: string[] }
	| { kind: "shared"; stored: StoredPlayerMission };

const missionsOf = (db: Db) =>
	db.collection<StoredPlayerMission>(PLAYER_MISSIONS);

const same = (left: PlayerMission, right: PlayerMission) =>
	JSON.stringify(left) === JSON.stringify(right);

/** A mission as its maker sees it. */
export function ownPlayerMission(
	stored: StoredPlayerMission
): OwnPlayerMission {
	const { shared, takenDown } = stored;
	return {
		id: stored._id,
		mission: stored.mission,
		revision: stored.revision,
		shared: shared && {
			at: shared.at.toISOString(),
			current: same(shared.mission, stored.mission),
		},
		takenDown: takenDown && {
			at: takenDown.at.toISOString(),
			reason: takenDown.reason,
		},
		updatedAt: stored.updatedAt.toISOString(),
	};
}

/** The maker's missions, last changed first. */
export async function ownPlayerMissions(
	db: Db,
	owner: string
): Promise<StoredPlayerMission[]> {
	return await missionsOf(db).find({ owner }).sort({ updatedAt: -1 }).toArray();
}

export async function findOwnPlayerMission(
	db: Db,
	owner: string,
	id: string
): Promise<StoredPlayerMission | null> {
	return (await missionsOf(db).findOne({ _id: id, owner })) ?? null;
}

/** Saves a draft: revision 0 makes it, every other one changes that save. */
export async function savePlayerMission(
	db: Db,
	input: {
		id: string;
		mission: PlayerMission;
		owner: string;
		revision: number;
	},
	now: Date
): Promise<SaveOutcome> {
	const missions = missionsOf(db);
	const { id, mission, owner, revision } = input;
	let stored = (await missions.findOne({ _id: id })) ?? null;
	if (!stored) {
		if (revision !== 0) {
			return { kind: "missing" };
		}
		if (
			(await missions.countDocuments({ owner })) >=
			PLAYER_MISSION_LIMITS.perAccount
		) {
			return { kind: "full" };
		}
		const fields = {
			createdAt: now,
			mission,
			owner,
			revision: 1,
			shared: null,
			takenDown: null,
			updatedAt: now,
		};
		if (await insertOnce(missions, id, fields)) {
			return { kind: "saved", stored: { _id: id, ...fields } };
		}
		// The same new draft was sent twice at once: read what the other wrote.
		stored = (await missions.findOne({ _id: id })) ?? null;
	}
	if (stored?.owner !== owner) {
		return { kind: "missing" };
	}
	if (same(stored.mission, mission)) {
		return { kind: "saved", stored };
	}
	const written = await missions.updateOne(
		{ _id: id, owner, revision },
		{ $set: { mission, revision: revision + 1, updatedAt: now } }
	);
	return written.matchedCount === 1
		? {
				kind: "saved",
				stored: { ...stored, mission, revision: revision + 1, updatedAt: now },
			}
		: { kind: "changed" };
}

/** Removes a draft and its page; removing it twice is fine. */
export async function deletePlayerMission(
	db: Db,
	owner: string,
	id: string
): Promise<void> {
	await missionsOf(db).deleteOne({ _id: id, owner });
}

/** Puts the save the maker looks at on the mission's own page. A newer save
 * from another tab is not shared unseen. */
export async function sharePlayerMission(
	db: Db,
	input: {
		id: string;
		maker: SharedPlayerMission["maker"];
		owner: string;
		revision: number;
	},
	now: Date
): Promise<ShareOutcome> {
	const { id, maker, owner, revision } = input;
	const stored = await findOwnPlayerMission(db, owner, id);
	if (!stored) {
		return { kind: "missing" };
	}
	if (stored.takenDown) {
		return { kind: "takenDown" };
	}
	if (stored.revision !== revision) {
		return { kind: "changed" };
	}
	const missing = playerMissionMissing(stored.mission);
	if (missing.length > 0) {
		return { kind: "unfinished", missing };
	}
	const { mission } = stored;
	const shared = { at: stored.shared?.at ?? now, maker, mission, revision };
	const written = await missionsOf(db).updateOne(
		{ _id: id, owner, revision, takenDown: null },
		{ $set: { shared } }
	);
	return written.matchedCount === 1
		? { kind: "shared", stored: { ...stored, shared } }
		: { kind: "changed" };
}

/** Takes the page away; the draft stays. */
export async function unsharePlayerMission(
	db: Db,
	owner: string,
	id: string
): Promise<StoredPlayerMission | null> {
	await missionsOf(db).updateOne(
		{ _id: id, owner },
		{ $set: { shared: null } }
	);
	return await findOwnPlayerMission(db, owner, id);
}

/** The mission a public page shows, or null: not shared, or taken down. */
export async function sharedPlayerMission(
	db: Db,
	id: string
): Promise<SharedPlayerMission | null> {
	const stored = await missionsOf(db).findOne({ _id: id, takenDown: null });
	if (!stored?.shared) {
		return null;
	}
	const { at, maker, mission } = stored.shared;
	return { id, maker, mission, sharedAt: at.toISOString() };
}

/**
 * Staff close a shared page. The first takedown keeps its name and reason.
 * False when nothing is shared under the id.
 */
export async function takeDownPlayerMission(
	db: Db,
	input: { by: { id: string; name: string }; id: string; reason: string },
	now: Date
): Promise<boolean> {
	const missions = missionsOf(db);
	const { by, id, reason } = input;
	const stored = await missions.findOne({ _id: id });
	if (!stored) {
		return false;
	}
	if (stored.takenDown) {
		return true;
	}
	if (!stored.shared) {
		return false;
	}
	await missions.updateOne(
		{ _id: id, takenDown: null },
		{ $set: { takenDown: { at: now, by, reason } } }
	);
	return true;
}

/** Staff open a page again that was closed by mistake. False when staff did
 * not close it. */
export async function restorePlayerMission(
	db: Db,
	id: string
): Promise<boolean> {
	const written = await missionsOf(db).updateOne(
		{ _id: id, takenDown: { $ne: null } },
		{ $set: { takenDown: null } }
	);
	return written.matchedCount === 1;
}

/** Two accounts of one person became one: the missions go along. */
export async function joinPlayerMissions(
	db: Db,
	join: { fromUserId: string; intoUserId: string }
): Promise<void> {
	const missions = missionsOf(db);
	const moving = await missions.find({ owner: join.fromUserId }).toArray();
	for (const { _id } of moving) {
		await missions.updateOne({ _id }, { $set: { owner: join.intoUserId } });
	}
}

/** Finds an account's missions; made in the background at start. */
export const ensurePlayerMissionIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database
		.run((db) => missionsOf(db).createIndex({ owner: 1, updatedAt: -1 }))
		.pipe(
			Effect.tapError(() =>
				Effect.logWarning("Renown could not create the player mission index")
			),
			Effect.orElseSucceed(() => "")
		);
});
