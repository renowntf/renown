import { PRIVATE_SERVER_ALLOW_MAX } from "@renown/game-data";
import type { Db } from "mongodb";
import { z } from "zod";

import { isDuplicateKey } from "./lib/mongo-once";

// Private servers, off by default. A private game server has an allow-list of
// SteamID64s. The heartbeat answer carries the flag and the list to the game
// server, which turns away everyone else and leaves the server browser. A
// private server is also left out of the site's live server list and of the
// queue.
//
// Two ways lead here. An admin marks a server private (routes/server-access):
// it stays so until an admin changes it back. A Renown Pass holder opens one
// (private-server-store.ts): the record then names them as `owner`, and only
// that claim opens and closes it.

export const SERVER_ACCESS = "renown_server_access";
/** Most players one private server's list holds. The plugin keeps as many. */
export const SERVER_ACCESS_ALLOW_MAX = PRIVATE_SERVER_ALLOW_MAX;

const STEAM_ID64 = /^[0-9]{17}$/;

export const serverAccessSchema = z
	.object({
		allow: z.array(z.string().regex(STEAM_ID64)).max(SERVER_ACCESS_ALLOW_MAX),
		private: z.boolean(),
	})
	.strict();

export type ServerAccess = z.infer<typeof serverAccessSchema>;

/** Every server without a record is public. */
export const PUBLIC_SERVER_ACCESS: ServerAccess = { allow: [], private: false };

type StoredServerAccess = {
	_id: string;
	allow?: unknown;
	/** The Pass holder's SteamID64. Null for a record an admin set. */
	owner?: string | null;
	private?: unknown;
	updatedAt?: Date;
};

/** The servers marked private now. */
export async function privateServers(db: Db): Promise<Set<string>> {
	const rows = await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.find({ private: true })
		.toArray();
	return new Set(rows.map((row) => String(row._id)));
}

/** The game server's access. A missing or broken record is public. */
export async function readServerAccess(
	db: Db,
	serverId: string
): Promise<ServerAccess> {
	return (await readOwnedAccess(db, serverId)).access;
}

/** A server's access as it was read, and the write it was read from. */
export interface OwnedAccess {
	access: ServerAccess;
	owner: string | null;
	serverId: string;
	updatedAt: Date | undefined;
}

/** The same, with the Pass holder it is private for, if one opened it. */
export async function readOwnedAccess(
	db: Db,
	serverId: string
): Promise<OwnedAccess> {
	const stored = await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.findOne({ _id: serverId });
	const read = {
		owner: stored?.owner ?? null,
		serverId,
		updatedAt: stored?.updatedAt,
	};
	if (stored?.private !== true) {
		return { ...read, access: PUBLIC_SERVER_ACCESS };
	}
	const allow = Array.isArray(stored.allow)
		? stored.allow.filter(
				(steamId): steamId is string =>
					typeof steamId === "string" && STEAM_ID64.test(steamId)
			)
		: [];
	return {
		...read,
		access: {
			allow: [...new Set(allow)].slice(0, SERVER_ACCESS_ALLOW_MAX),
			private: true,
		},
	};
}

let accessChanged: ((serverId: string, isPrivate: boolean) => void) | null =
	null;

/** Who hears of a server going private or public (live-counts.ts). */
export function onServerAccess(
	listener: (serverId: string, isPrivate: boolean) => void
): void {
	accessChanged = listener;
}

/** The server's heartbeat row and the live counts take the flag at once. */
async function flagRow(
	db: Db,
	serverId: string,
	isPrivate: boolean
): Promise<void> {
	accessChanged?.(serverId, isPrivate);
	await db
		.collection("renown_server_heartbeats")
		.updateOne({ serverId }, { $set: { private: isPrivate } });
}

/**
 * Makes a Pass holder's server public again. A record that is no longer
 * theirs, such as one an admin set since, stays as it is.
 */
export async function releaseServerAccess(
	db: Db,
	serverId: string,
	owner: string,
	now: Date
): Promise<void> {
	const released = await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.updateOne(
			{ _id: serverId, owner },
			{ $set: { ...PUBLIC_SERVER_ACCESS, owner: null, updatedAt: now } }
		);
	if (released.matchedCount > 0) {
		await flagRow(db, serverId, false);
	}
}

/**
 * Saves the game server's access. Its heartbeat row takes the flag at once,
 * so the live list, the live counts and the queue leave a private server out
 * before its next heartbeat. `owner` is the Pass holder it is private for.
 */
export async function writeServerAccess(
	db: Db,
	serverId: string,
	access: ServerAccess,
	now: Date,
	owner: string | null = null
): Promise<ServerAccess> {
	const saved: ServerAccess = {
		allow: access.private ? [...new Set(access.allow)] : [],
		private: access.private,
	};
	await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.updateOne(
			{ _id: serverId },
			{ $set: { ...saved, owner, updatedAt: now } },
			{ upsert: true }
		);
	await flagRow(db, serverId, saved.private);
	return saved;
}

export const sameList = (a: readonly string[], b: readonly string[]): boolean =>
	a.length === b.length && a.every((entry, index) => entry === b[index]);

/**
 * Keeps a server private for `owner` and this list, in the heartbeat that
 * read `before`. A change made since that read stays, such as the one of an
 * admin who took the server back. Answers the access in force.
 */
export async function holdServerAccess(
	db: Db,
	before: OwnedAccess,
	list: readonly string[],
	owner: string,
	now: Date
): Promise<ServerAccess> {
	const { serverId, updatedAt } = before;
	const access: ServerAccess = { allow: [...new Set(list)], private: true };
	if (before.owner === owner && sameList(before.access.allow, access.allow)) {
		return access;
	}
	try {
		const written = await db
			.collection<StoredServerAccess>(SERVER_ACCESS)
			.updateOne(
				{ _id: serverId, updatedAt: updatedAt ?? { $exists: false } },
				{ $set: { ...access, owner, updatedAt: now } },
				{ upsert: updatedAt === undefined }
			);
		if (written.matchedCount + written.upsertedCount > 0) {
			await flagRow(db, serverId, true);
			return access;
		}
	} catch (error) {
		// Another request made the server's first record meanwhile.
		if (!isDuplicateKey(error)) {
			throw error;
		}
	}
	return await readServerAccess(db, serverId);
}
