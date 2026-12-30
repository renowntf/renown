import { randomUUID } from "node:crypto";
import {
	STAFF_ALL_SERVERS,
	STAFF_ROLE_PRESETS,
	STAFF_STAC_NAME,
	type StaffActor,
	type StaffAdminRequest,
	staffFlags,
	staffServers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import { insertOnce } from "./lib/mongo-once";
import { ADMINS, LOG, type StoredAdmin, type StoredLog } from "./staff-store";
import { userName, userOfSteamId } from "./staff-users";
import { announceStaffChange } from "./staff-push";

// The changes of server staff (staff-store.ts has the reads): adding,
// changing and removing admins, each written to the log. Bans and unbans are
// in staff-bans.ts.

export async function writeLog(
	db: Db,
	entry: Omit<StoredLog, "_id">,
	key?: string
): Promise<void> {
	await db
		.collection<StoredLog>(LOG)
		.insertOne({ _id: key ?? randomUUID(), ...entry });
	// Every change is logged, so this wakes the servers waiting for one.
	announceStaffChange();
}

type EntryFields = Omit<StoredAdmin, "_id" | "addedBy">;

/** The same entry, whenever it was saved: an edit sent twice is no change. */
function isSameEntry(one: EntryFields, other: EntryFields): boolean {
	return (
		one.flags === other.flags &&
		one.immunity === other.immunity &&
		one.name === other.name &&
		one.role === other.role &&
		one.servers.join() === other.servers.join()
	);
}

export function serversDetail(servers: readonly string[]): string {
	return servers.includes(STAFF_ALL_SERVERS)
		? "every server"
		: servers.join(", ");
}

/** Adds an admin (`add`), or changes the entry `from` names. Nothing is saved
 * when they are "listed" already, or when somebody "changed" or removed the
 * entry since. */
export async function saveStaffAdmin(
	db: Db,
	request: StaffAdminRequest,
	actor: StaffActor,
	now: Date
): Promise<"changed" | "listed" | "saved"> {
	const admins = db.collection<StoredAdmin>(ADMINS);
	const flags = staffFlags(request.flags);
	const servers = staffServers(request.servers);
	const fields = {
		flags,
		immunity: request.immunity,
		name: request.name,
		role: request.role,
		servers,
		steamId: request.steamId,
		updatedAt: now,
	};
	if (request.add) {
		const entry = { ...fields, addedBy: actor };
		if (!(await insertOnce(admins, request.steamId, entry))) {
			return "listed";
		}
	} else {
		const kept = await admins.findOne({ _id: request.steamId });
		if (kept && isSameEntry(kept, fields)) {
			return "saved";
		}
		if (!kept || kept.updatedAt.toISOString() !== request.from) {
			return "changed";
		}
		const { matchedCount } = await admins.updateOne(
			{ _id: request.steamId, updatedAt: kept.updatedAt },
			{ $set: fields }
		);
		if (matchedCount !== 1) {
			return "changed";
		}
	}
	await writeLog(db, {
		action: request.add ? "admin-add" : "admin-edit",
		at: now,
		by: actor,
		detail: `${STAFF_ROLE_PRESETS[request.role].label}, flags ${flags}, immunity ${request.immunity}, ${serversDetail(servers)}`,
		from: "web",
		target: { name: request.name, steamId: request.steamId },
	});
	return "saved";
}

/** Takes an admin off the list. False when they were not on it. */
export async function removeStaffAdmin(
	db: Db,
	steamId: string,
	actor: StaffActor,
	now: Date
): Promise<boolean> {
	const admins = db.collection<StoredAdmin>(ADMINS);
	const existing = await admins.findOne({ _id: steamId });
	if (!existing) {
		return false;
	}
	await admins.deleteOne({ _id: steamId });
	await writeLog(db, {
		action: "admin-remove",
		at: now,
		by: actor,
		detail: "",
		from: "web",
		target: { name: existing.name, steamId },
	});
	return true;
}

/** The name to show for a Steam ID: its account's, an admin's, or the one given. */
export async function nameOfSteamId(
	db: Db,
	steamId: string,
	given: string | undefined
): Promise<string> {
	const user = await userOfSteamId(db, steamId);
	if (user && userName(user)) {
		return userName(user);
	}
	const admin = await db
		.collection<StoredAdmin>(ADMINS)
		.findOne({ _id: steamId });
	return admin?.name || given?.trim() || steamId;
}

/** StAC, for the bans it makes on its own. */
export const STAC_ACTOR: StaffActor = {
	id: "game:stac",
	name: STAFF_STAC_NAME,
};

/** The name of the admin behind a ban typed in game, or the console's. */
export async function gameActor(
	db: Db,
	bySteamId: string | undefined
): Promise<StaffActor> {
	if (!bySteamId) {
		return { id: "game:console", name: "Server console" };
	}
	return {
		id: `game:${bySteamId}`,
		name: await nameOfSteamId(db, bySteamId, undefined),
	};
}
