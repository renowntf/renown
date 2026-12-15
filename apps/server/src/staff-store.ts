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
	type StaffBan,
	type StaffLogAction,
	type StaffLogEntry,
	type ServerStaffRole,
	type StaffServer,
	type StaffViewer,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db, ObjectId } from "mongodb";

import { Database } from "./services/database";
import { storedUserIds } from "./steam-account";

// Server staff (game-data staff.ts): the admins and bans every game server
// fetches, the staff page's view of them, and the log of who changed what.
// The changes are in staff-writes.ts.
//
// Collections:
//   renown_staff_admins  one per Steam ID on the admin list
//   renown_staff_bans    one per banned Steam ID, with or without an account
//   renown_staff_log     every change, newest first on the page
//   renown_staff_sync    when each game server last fetched the list
//
// A ban on every server of a Steam ID with a site account is also Better
// Auth's own ban (user.banned, banReason, banExpires), so the account and the
// servers say the same. An account banned on the site the other way is
// banned on every server too.

export const ADMINS = "renown_staff_admins";
export const BANS = "renown_staff_bans";
export const LOG = "renown_staff_log";
const SYNC = "renown_staff_sync";
/** Rows read at most per list; far more than a staff list holds. */
const LIST_MAX = 2000;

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

export interface StoredBan {
	_id: string;
	steamId: string;
	name: string;
	reason: string;
	servers: string[];
	at: Date;
	expiresAt: Date | null;
	by: StaffActor;
	source: "game" | "web";
}

export interface StoredLog {
	_id: string;
	at: Date;
	action: StaffLogAction;
	by: StaffActor;
	target: { name: string; steamId: string };
	detail: string;
	from: "game" | "web";
}

export interface StoredUser {
	_id: string | ObjectId;
	name?: unknown;
	role?: unknown;
	banned?: unknown;
	banReason?: unknown;
	banExpires?: unknown;
}

interface StoredAccount {
	accountId?: unknown;
	providerId?: unknown;
	userId?: unknown;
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
}

export interface GameStaffAnswer {
	version: string;
	refreshSeconds: number;
	admins: GameStaffAdmin[];
	bans: GameStaffBan[];
}

export const ensureStaffIndexes = Effect.gen(function* () {
	const database = yield* Database;
	yield* database.run(async (db) => {
		await db.collection(LOG).createIndex({ at: -1 });
	});
}).pipe(Effect.ignore);

function appliesTo(servers: readonly string[], serverId: string): boolean {
	return servers.includes(STAFF_ALL_SERVERS) || servers.includes(serverId);
}

function inForce(expiresAt: unknown, now: Date): boolean {
	return (
		expiresAt === null ||
		expiresAt === undefined ||
		(expiresAt instanceof Date && expiresAt.getTime() > now.getTime())
	);
}

/** Steam ID by site user id, for the users given. */
async function steamIdsOfUsers(
	db: Db,
	userIds: readonly string[]
): Promise<Map<string, string>> {
	const steamIds = new Map<string, string>();
	if (userIds.length === 0) {
		return steamIds;
	}
	const accounts = await db
		.collection<StoredAccount>("account")
		.find({
			providerId: "steam",
			userId: { $in: userIds.flatMap(storedUserIds) },
		})
		.limit(userIds.length * 2)
		.toArray();
	for (const account of accounts) {
		if (typeof account.accountId === "string" && account.userId) {
			steamIds.set(String(account.userId), account.accountId);
		}
	}
	return steamIds;
}

/** The site user a Steam ID signed in as, if any. */
export async function userOfSteamId(
	db: Db,
	steamId: string
): Promise<StoredUser | null> {
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: steamId, providerId: "steam" });
	if (!account?.userId) {
		return null;
	}
	return await db
		.collection<StoredUser>("user")
		.findOne({ _id: { $in: storedUserIds(String(account.userId)) } });
}

export function userName(user: StoredUser): string {
	return typeof user.name === "string" ? user.name.trim() : "";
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

/** Accounts banned on the site itself, still in force. */
async function siteBans(
	db: Db,
	now: Date
): Promise<
	{ expiresAt: Date | null; name: string; reason: string; steamId: string }[]
> {
	const users = (
		await db
			.collection<StoredUser>("user")
			.find({ banned: true })
			.limit(LIST_MAX)
			.toArray()
	).filter((user) => inForce(user.banExpires, now));
	const steamIds = await steamIdsOfUsers(
		db,
		users.map((user) => String(user._id))
	);
	return users.flatMap((user) => {
		const steamId = steamIds.get(String(user._id));
		return steamId
			? [
					{
						expiresAt: user.banExpires instanceof Date ? user.banExpires : null,
						name: userName(user) || steamId,
						reason:
							typeof user.banReason === "string" ? user.banReason : "Banned",
						steamId,
					},
				]
			: [];
	});
}

/** Every ban in force: the list's rows, then the site's own bans on top. */
async function bansInForce(db: Db, now: Date): Promise<StaffBan[]> {
	const rows = (
		await db.collection<StoredBan>(BANS).find({}).limit(LIST_MAX).toArray()
	).filter((row) => inForce(row.expiresAt, now));
	const bans = new Map<string, StaffBan>();
	for (const row of rows) {
		bans.set(row.steamId, {
			at: row.at.toISOString(),
			by: row.by.name,
			expiresAt: row.expiresAt?.toISOString() ?? null,
			name: row.name,
			reason: row.reason,
			servers: row.servers,
			source: row.source,
			steamId: row.steamId,
		});
	}
	for (const ban of await siteBans(db, now)) {
		const row = bans.get(ban.steamId);
		if (row?.servers.includes(STAFF_ALL_SERVERS)) {
			continue;
		}
		bans.set(ban.steamId, {
			at: row?.at ?? now.toISOString(),
			by: row?.by ?? "Site ban",
			expiresAt: ban.expiresAt?.toISOString() ?? null,
			name: row?.name ?? ban.name,
			reason: ban.reason,
			servers: [STAFF_ALL_SERVERS],
			source: "site",
			steamId: ban.steamId,
		});
	}
	return [...bans.values()].sort((a, b) => b.at.localeCompare(a.at));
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
	const admins: StaffAdmin[] = rows.map((row) => ({
		addedBy: row.addedBy.name,
		flags: row.flags,
		immunity: row.immunity,
		name: row.name,
		role: row.role,
		servers: row.servers,
		source: "list",
		steamId: row.steamId,
		updatedAt: row.updatedAt.toISOString(),
	}));
	const listed = new Set(rows.map((row) => row.steamId));
	for (const site of await siteAdmins(db)) {
		if (!listed.has(site.steamId)) {
			admins.push({
				addedBy: null,
				flags: STAFF_ROLE_PRESETS.owner.flags,
				immunity: STAFF_ROLE_PRESETS.owner.immunity,
				name: site.name,
				role: "owner",
				servers: [STAFF_ALL_SERVERS],
				source: "site",
				steamId: site.steamId,
				updatedAt: null,
			});
		}
	}
	return admins.sort((a, b) => a.name.localeCompare(b.name));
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
	const bans = (await bansInForce(db, now))
		.filter((ban) => appliesTo(ban.servers, serverId))
		.map((ban) => ({
			expiresAt:
				ban.expiresAt === null
					? null
					: Math.floor(Date.parse(ban.expiresAt) / 1000),
			reason: ban.reason,
			servers: ban.servers,
			steamId64: ban.steamId,
		}))
		.sort((a, b) => a.steamId64.localeCompare(b.steamId64));
	const version = createHash("sha256")
		.update(JSON.stringify({ admins, bans }))
		.digest("hex")
		.slice(0, 16);
	return { admins, bans, refreshSeconds: STAFF_REFRESH_SECONDS, version };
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
		bans: await bansInForce(db, now),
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
