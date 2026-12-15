import { randomUUID } from "node:crypto";
import {
	STAFF_ALL_SERVERS,
	STAFF_ROLE_PRESETS,
	type StaffActor,
	type StaffAdminRequest,
	staffFlags,
	staffServers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	ADMINS,
	BANS,
	LOG,
	type StoredAdmin,
	type StoredBan,
	type StoredLog,
	type StoredUser,
	userName,
	userOfSteamId,
} from "./staff-store";
import { announceStaffChange } from "./staff-push";

// The changes of server staff (staff-store.ts has the reads): adding,
// changing and removing admins, bans and unbans from the staff page or typed
// in game, each written to the log.

async function writeLog(db: Db, entry: Omit<StoredLog, "_id">): Promise<void> {
	await db
		.collection<StoredLog>(LOG)
		.insertOne({ _id: randomUUID(), ...entry });
	// Every change is logged, so this wakes the servers waiting for one.
	announceStaffChange();
}

function serversDetail(servers: readonly string[]): string {
	return servers.includes(STAFF_ALL_SERVERS)
		? "every server"
		: servers.join(", ");
}

/** Adds an admin, or changes one. Answers which it was. */
export async function saveStaffAdmin(
	db: Db,
	request: StaffAdminRequest,
	actor: StaffActor,
	now: Date
): Promise<"added" | "edited"> {
	const admins = db.collection<StoredAdmin>(ADMINS);
	const existing = await admins.findOne({ _id: request.steamId });
	const flags = staffFlags(request.flags);
	const servers = staffServers(request.servers);
	await admins.updateOne(
		{ _id: request.steamId },
		{
			$set: {
				flags,
				immunity: request.immunity,
				name: request.name,
				role: request.role,
				servers,
				steamId: request.steamId,
				updatedAt: now,
			},
			$setOnInsert: { addedBy: actor },
		},
		{ upsert: true }
	);
	await writeLog(db, {
		action: existing ? "admin-edit" : "admin-add",
		at: now,
		by: actor,
		detail: `${STAFF_ROLE_PRESETS[request.role].label}, flags ${flags}, immunity ${request.immunity}, ${serversDetail(servers)}`,
		from: "web",
		target: { name: request.name, steamId: request.steamId },
	});
	return existing ? "edited" : "added";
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
async function nameOfSteamId(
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

export interface StaffBanInput {
	steamId: string;
	name?: string;
	reason: string;
	/** null: permanent. */
	minutes: number | null;
	servers: string[];
}

/** Bans a Steam ID; a ban on every server also bans its site account. */
export async function banStaff(
	db: Db,
	ban: StaffBanInput,
	actor: StaffActor,
	from: "game" | "web",
	now: Date,
	where = ""
): Promise<void> {
	const servers = staffServers(ban.servers);
	const expiresAt =
		ban.minutes === null
			? null
			: new Date(now.getTime() + ban.minutes * 60_000);
	const name = await nameOfSteamId(db, ban.steamId, ban.name);
	await db.collection<StoredBan>(BANS).updateOne(
		{ _id: ban.steamId },
		{
			$set: {
				at: now,
				by: actor,
				expiresAt,
				name,
				reason: ban.reason,
				servers,
				source: from,
				steamId: ban.steamId,
			},
		},
		{ upsert: true }
	);
	if (servers.includes(STAFF_ALL_SERVERS)) {
		const user = await userOfSteamId(db, ban.steamId);
		if (user) {
			await db.collection<StoredUser>("user").updateOne(
				{ _id: user._id },
				{
					$set: {
						banExpires: expiresAt,
						banReason: ban.reason,
						banned: true,
					},
				}
			);
		}
	}
	await writeLog(db, {
		action: "ban",
		at: now,
		by: actor,
		detail: `${ban.minutes === null ? "Permanent" : `${ban.minutes} min`}, ${serversDetail(servers)}${where}: ${ban.reason}`,
		from,
		target: { name, steamId: ban.steamId },
	});
}

/** Lifts a ban, on the list and on the site account. False when there was none. */
export async function unbanStaff(
	db: Db,
	steamId: string,
	actor: StaffActor,
	from: "game" | "web",
	now: Date,
	where = ""
): Promise<boolean> {
	const bans = db.collection<StoredBan>(BANS);
	const row = await bans.findOne({ _id: steamId });
	const user = await userOfSteamId(db, steamId);
	const siteBanned = user?.banned === true;
	if (!(row || siteBanned)) {
		return false;
	}
	if (row) {
		await bans.deleteOne({ _id: steamId });
	}
	if (user && siteBanned) {
		await db
			.collection<StoredUser>("user")
			.updateOne(
				{ _id: user._id },
				{ $set: { banExpires: null, banReason: null, banned: false } }
			);
	}
	await writeLog(db, {
		action: "unban",
		at: now,
		by: actor,
		detail: where.replace(/^, /, ""),
		from,
		target: {
			name: row?.name || (user ? userName(user) : "") || steamId,
			steamId,
		},
	});
	return true;
}
