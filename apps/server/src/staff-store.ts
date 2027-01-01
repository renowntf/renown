import { createHash } from "node:crypto";
import {
	STAFF_ALL_SERVERS,
	STAFF_LOG_MAX,
	STAFF_REFRESH_SECONDS,
	STAFF_ROLE_PRESETS,
	STAFF_SYNC_STALE_MS,
	type StaffActor,
	type StaffAdmin,
	type StaffAnswer,
	type StaffLogAction,
	type StaffLogEntry,
	type ServerStaffRole,
	type StaffServer,
	type StaffViewer,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { Database } from "./services/database";
import { IP_BANS, staffBansInForce } from "./staff-ban-store";
import {
	LIST_MAX,
	type StoredUser,
	steamIdsOfUsers,
	userName,
} from "./staff-users";

// Server staff (game-data staff.ts): the admins and bans every game server
// fetches, the staff page's view of them, and the log of who changed what.
// The changes are in staff-writes.ts and staff-bans.ts.
//
// Collections:
//   renown_staff_admins  one per Steam ID on the admin list
//   renown_staff_bans, renown_staff_ip_bans  the bans (staff-ban-store.ts)
//   renown_staff_log     every change, newest first on the page
//   renown_staff_sync    when each game server last fetched the list
//
// A ban on every server of a Steam ID with a site account is also Better
// Auth's own ban (user.banned, banReason, banExpires), so the account and the
// servers say the same. An account banned on the site the other way is
// banned on every server too.

export const ADMINS = "renown_staff_admins";
export const LOG = "renown_staff_log";
const SYNC = "renown_staff_sync";

export interface StoredAdmin {
	_id: string;
	steamId: string;
	name: string;
	role: ServerStaffRole;
	flags: string;
	immunity: number;
	servers: string[];
	addedBy: StaffActor;
	updatedAt: Date;
}

export interface StoredLog {
	_id: string;
	at: Date;
	action: StaffLogAction;
	by: StaffActor;
	/** A ban of an IP alone has no Steam ID (""). */
	target: { ip?: string; name: string; steamId: string };
	detail: string;
	from: "game" | "web";
}

/** An admin as a game server gets it. */
export interface GameStaffAdmin {
	steamId64: string;
	name: string;
	flags: string;
	immunity: number;
	role: ServerStaffRole;
}

/** A ban as a game server gets it: `expiresAt` in unix seconds, null = permanent. */
export interface GameStaffBan {
	steamId64: string;
	reason: string;
	expiresAt: number | null;
	servers: string[];
	/** Only when the site still needs this account's IP (action "add-ip"). */
	withIp?: true;
}

/** A banned IP as a game server gets it, and the account it belongs to. */
export interface GameStaffIpBan {
	ip: string;
	steamId64: string | null;
	reason: string;
	expiresAt: number | null;
}

export interface GameStaffAnswer {
	version: string;
	refreshSeconds: number;
	admins: GameStaffAdmin[];
	bans: GameStaffBan[];
	ipBans: GameStaffIpBan[];
}

export const ensureStaffIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await db.collection(LOG).createIndex({ at: -1 });
		await db
			.collection(IP_BANS)
			.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
	});
}).pipe(Effect.ignore);

function appliesTo(servers: readonly string[], serverId: string): boolean {
	return servers.includes(STAFF_ALL_SERVERS) || servers.includes(serverId);
}

/** Accounts with the site's admin role that play with a Steam account. */
async function siteAdmins(
	db: Db
): Promise<{ name: string; steamId: string }[]> {
	const users = await db
		.collection<StoredUser>("user")
		.find({ role: "admin" })
		.limit(LIST_MAX)
		.toArray();
	const steamIds = await steamIdsOfUsers(
		db,
		users.map((user) => String(user._id))
	);
	return users.flatMap((user) => {
		const steamId = steamIds.get(String(user._id));
		return steamId ? [{ name: userName(user) || steamId, steamId }] : [];
	});
}

/**
 * Every admin: the list, then site admins the list does not name. Those are
 * the site's owners: root on every server until staff put them on the list.
 */
export async function allAdmins(db: Db): Promise<StaffAdmin[]> {
	const rows = await db
		.collection<StoredAdmin>(ADMINS)
		.find({})
		.limit(LIST_MAX)
		.toArray();
	const sites = await siteAdmins(db);
	const siteIds = new Set(sites.map((site) => site.steamId));
	const admins: StaffAdmin[] = rows.map((row) => ({
		addedBy: row.addedBy.name,
		flags: row.flags,
		immunity: row.immunity,
		name: row.name,
		role: row.role,
		servers: row.servers,
		siteAdmin: siteIds.has(row.steamId),
		source: "list",
		steamId: row.steamId,
		updatedAt: row.updatedAt.toISOString(),
	}));
	const listed = new Set(rows.map((row) => row.steamId));
	for (const site of sites) {
		if (!listed.has(site.steamId)) {
			admins.push({
				addedBy: null,
				flags: STAFF_ROLE_PRESETS.owner.flags,
				immunity: STAFF_ROLE_PRESETS.owner.immunity,
				name: site.name,
				role: "owner",
				servers: [STAFF_ALL_SERVERS],
				siteAdmin: true,
				source: "site",
				steamId: site.steamId,
				updatedAt: null,
			});
		}
	}
	return admins.sort((a, b) => a.name.localeCompare(b.name));
}

/** The owners and admins, one Steam ID each: who hears what staff must know. */
export async function staffToTell(db: Db): Promise<string[]> {
	const admins = (await allAdmins(db)).filter(
		(admin) => admin.role === "owner" || admin.role === "admin"
	);
	return [...new Set(admins.map((admin) => admin.steamId))];
}

/** True for an owner, on the list or not. No ban holds for one. */
export async function isStaffOwner(db: Db, steamId: string): Promise<boolean> {
	return (await allAdmins(db)).some(
		(admin) => admin.steamId === steamId && admin.role === "owner"
	);
}

/** What one game server gets: its admins and the bans that apply to it. */
export async function readGameStaff(
	db: Db,
	serverId: string,
	now: Date
): Promise<GameStaffAnswer> {
	const admins = (await allAdmins(db))
		.filter((admin) => appliesTo(admin.servers, serverId))
		.map((admin) => ({
			flags: admin.flags,
			immunity: admin.immunity,
			name: admin.name,
			role: admin.role,
			steamId64: admin.steamId,
		}))
		.sort((a, b) => a.steamId64.localeCompare(b.steamId64));
	const inForce = await staffBansInForce(db, now);
	const seconds = (at: string | null) =>
		at === null ? null : Math.floor(Date.parse(at) / 1000);
	const bans = inForce.bans
		.filter((ban) => appliesTo(ban.servers, serverId))
		.map(
			(ban): GameStaffBan => ({
				expiresAt: seconds(ban.expiresAt),
				reason: ban.reason,
				servers: ban.servers,
				steamId64: ban.steamId,
				...(ban.waitsForIp ? { withIp: true } : {}),
			})
		)
		.sort((a, b) => a.steamId64.localeCompare(b.steamId64));
	const ipBans = inForce.ipBans
		.filter((ban) => appliesTo(ban.servers, serverId))
		.map(
			(ban): GameStaffIpBan => ({
				expiresAt: seconds(ban.expiresAt),
				ip: ban.ip,
				reason: ban.reason,
				steamId64: ban.steamId,
			})
		)
		.sort((a, b) =>
			`${a.ip} ${a.steamId64}`.localeCompare(`${b.ip} ${b.steamId64}`)
		);
	const version = createHash("sha256")
		.update(JSON.stringify({ admins, bans, ipBans }))
		.digest("hex")
		.slice(0, 16);
	return {
		admins,
		bans,
		ipBans,
		refreshSeconds: STAFF_REFRESH_SECONDS,
		version,
	};
}

/** A game server got a good answer. */
export async function noteStaffSync(
	db: Db,
	serverId: string,
	now: Date
): Promise<void> {
	await db
		.collection<{ _id: string; lastSyncAt: Date; serverId: string }>(SYNC)
		.updateOne(
			{ _id: serverId },
			{ $set: { lastSyncAt: now, serverId } },
			{ upsert: true }
		);
}

/** Each known server, its name from its heartbeat and its last sync. */
export async function staffServerRows(
	db: Db,
	serverIds: readonly string[],
	now: Date
): Promise<StaffServer[]> {
	const syncs = await db
		.collection<{ _id: string; lastSyncAt?: unknown }>(SYNC)
		.find({ _id: { $in: [...serverIds] } })
		.limit(serverIds.length)
		.toArray();
	const beats = await db
		.collection<{ label?: unknown; serverId?: unknown }>(
			"renown_server_heartbeats"
		)
		.find({ serverId: { $in: [...serverIds] } })
		.limit(serverIds.length)
		.toArray();
	return serverIds.map((id) => {
		const sync = syncs.find((row) => row._id === id);
		const beat = beats.find((row) => row.serverId === id);
		const last = sync?.lastSyncAt instanceof Date ? sync.lastSyncAt : null;
		return {
			id,
			label: typeof beat?.label === "string" && beat.label ? beat.label : id,
			lastSyncAt: last?.toISOString() ?? null,
			stale:
				last === null || now.getTime() - last.getTime() > STAFF_SYNC_STALE_MS,
		};
	});
}

/**
 * The signed-in site admin on the staff list: their row's role and flags, or
 * an owner's when they are not on it.
 */
export async function staffViewerOf(
	db: Db,
	user: StaffActor
): Promise<StaffViewer> {
	const steamId = (await steamIdsOfUsers(db, [user.id])).get(user.id) ?? null;
	const row = steamId
		? await db.collection<StoredAdmin>(ADMINS).findOne({ _id: steamId })
		: null;
	return {
		flags: row?.flags ?? STAFF_ROLE_PRESETS.owner.flags,
		name: user.name,
		role: row?.role ?? "owner",
		steamId,
	};
}

/** The staff page's view, for the admin signed in. */
export async function readStaffView(
	db: Db,
	serverIds: readonly string[],
	now: Date,
	you: StaffViewer
): Promise<StaffAnswer> {
	const log = await db
		.collection<StoredLog>(LOG)
		.find({})
		.sort({ at: -1 })
		.limit(STAFF_LOG_MAX)
		.toArray();
	return {
		admins: await allAdmins(db),
		...(await staffBansInForce(db, now)),
		log: log.map(
			(entry): StaffLogEntry => ({
				action: entry.action,
				at: entry.at.toISOString(),
				by: entry.by.name,
				detail: entry.detail,
				from: entry.from,
				id: entry._id,
				target: entry.target,
			})
		),
		servers: await staffServerRows(db, serverIds, now),
		you,
	};
}
