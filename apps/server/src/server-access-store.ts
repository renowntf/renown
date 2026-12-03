import type { Db } from "mongodb";
import { z } from "zod";

// Private servers (Renown Plus), off by default. An admin marks a game server
// private with an allow-list of SteamID64s: the owner and the party they
// invite. The heartbeat answer carries the flag and the list to the game
// server, which turns away everyone else and leaves the server browser. A
// private server is also left out of the site's live server list and of the
// queue. The purchase flow is not built: only an admin sets this for now.

export const SERVER_ACCESS = "renown_server_access";
/** Most players one private server's list holds. The plugin keeps as many. */
export const SERVER_ACCESS_ALLOW_MAX = 64;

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
	private?: unknown;
	updatedAt?: Date;
};

/** The game server's access. A missing or broken record is public. */
export async function readServerAccess(
	db: Db,
	serverId: string
): Promise<ServerAccess> {
	const stored = await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.findOne({ _id: serverId });
	if (stored?.private !== true) {
		return PUBLIC_SERVER_ACCESS;
	}
	const allow = Array.isArray(stored.allow)
		? stored.allow.filter(
				(steamId): steamId is string =>
					typeof steamId === "string" && STEAM_ID64.test(steamId)
			)
		: [];
	return {
		allow: [...new Set(allow)].slice(0, SERVER_ACCESS_ALLOW_MAX),
		private: true,
	};
}

/**
 * Saves the game server's access. Its heartbeat row takes the flag at once,
 * so the live list and the queue leave a private server out before its next
 * heartbeat.
 */
export async function writeServerAccess(
	db: Db,
	serverId: string,
	access: ServerAccess,
	now: Date
): Promise<ServerAccess> {
	const saved: ServerAccess = {
		allow: access.private ? [...new Set(access.allow)] : [],
		private: access.private,
	};
	await db
		.collection<StoredServerAccess>(SERVER_ACCESS)
		.updateOne(
			{ _id: serverId },
			{ $set: { ...saved, updatedAt: now } },
			{ upsert: true }
		);
	await db
		.collection("renown_server_heartbeats")
		.updateOne({ serverId }, { $set: { private: saved.private } });
	return saved;
}
