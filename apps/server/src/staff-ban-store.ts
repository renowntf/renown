import {
	STAFF_ALL_SERVERS,
	type StaffActor,
	type StaffBan,
	type StaffBanSource,
	type StaffIpBan,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	LIST_MAX,
	type StoredUser,
	steamIdsOfUsers,
	userName,
} from "./staff-users";

// The bans of server staff, read (staff-bans.ts has the changes).
//
//   renown_staff_bans     one per banned Steam ID, with or without an account
//   renown_staff_ip_bans  one per banned IP and the account it belongs to, or
//                         the IP alone. MongoDB deletes a timed one when it
//                         ends, so no address is kept for nothing.
//
// IP addresses go to the game servers and to the admin page's Servers area,
// and nowhere else.

export const BANS = "renown_staff_bans";
export const IP_BANS = "renown_staff_ip_bans";

interface StoredBanFields {
	name: string;
	reason: string;
	servers: string[];
	at: Date;
	expiresAt: Date | null;
	by: StaffActor;
	source: Exclude<StaffBanSource, "site">;
	/** StAC's own bans only. */
	detection?: string | null;
	demo?: string | null;
}

export interface StoredBan extends StoredBanFields {
	_id: string;
	steamId: string;
	/** Staff asked for their IP too. */
	withIp?: boolean;
}

export interface StoredIpBan extends StoredBanFields {
	/** ipBanKey: two banned accounts on one IP are two rows. */
	_id: string;
	/** What the staff page names it by. */
	id: string;
	ip: string;
	steamId: string | null;
}

export function ipBanKey(ip: string, steamId: string | null): string {
	return `${ip}|${steamId ?? ""}`;
}

export function inForce(expiresAt: unknown, now: Date): boolean {
	return (
		expiresAt === null ||
		expiresAt === undefined ||
		(expiresAt instanceof Date && expiresAt.getTime() > now.getTime())
	);
}

/** The rows still in force at `now`, as a database filter. */
const inForceAt = (now: Date) => ({
	$or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
});

const full = new Set<string>();

/** Says once in the log that a list holds more bans than the site reads. */
function noteFull(list: string, count: number): void {
	if (count < LIST_MAX) {
		full.delete(list);
	} else if (!full.has(list)) {
		full.add(list);
		console.warn(
			`Renown reads at most ${LIST_MAX} ${list}. The oldest ones above that do not reach the game servers.`
		);
	}
}

/** The server ban of a Steam ID, on every server or some, still in force. */
export async function staffBanOf(
	db: Db,
	steamId: string,
	now: Date
): Promise<StoredBan | null> {
	const ban = await db.collection<StoredBan>(BANS).findOne({ _id: steamId });
	return ban && inForce(ban.expiresAt, now) ? ban : null;
}

/** The single servers each of these mercs is banned from, still in force. A
 * ban on every server is not in it. */
export async function serversBannedFrom(
	db: Db,
	steamIds: readonly string[],
	now: Date
): Promise<Map<string, readonly string[]>> {
	if (steamIds.length === 0) {
		return new Map();
	}
	const bans = await db
		.collection<StoredBan>(BANS)
		.find({ _id: { $in: [...steamIds] } })
		.toArray();
	return new Map(
		bans
			.filter(
				(ban) =>
					inForce(ban.expiresAt, now) &&
					!ban.servers.includes(STAFF_ALL_SERVERS)
			)
			.map((ban) => [ban._id, ban.servers])
	);
}

/** Accounts banned on the site itself, still in force. */
async function siteBans(
	db: Db,
	now: Date
): Promise<
	{ expiresAt: Date | null; name: string; reason: string; steamId: string }[]
> {
	// The account does not say when it was banned, so these have no order.
	const users = await db
		.collection<StoredUser>("user")
		.find({
			$or: [{ banExpires: null }, { banExpires: { $gt: now } }],
			banned: true,
		})
		.limit(LIST_MAX)
		.toArray();
	noteFull("banned accounts", users.length);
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

function bothHave(row: StoredBanFields) {
	return {
		at: row.at.toISOString(),
		by: row.by.name,
		demo: row.demo ?? null,
		detection: row.detection ?? null,
		expiresAt: row.expiresAt?.toISOString() ?? null,
		name: row.name,
		reason: row.reason,
		servers: row.servers,
		source: row.source,
	};
}

/**
 * Every ban in force, newest first: the list's rows with the site's own bans
 * on top, and the banned IPs.
 */
export async function staffBansInForce(
	db: Db,
	now: Date
): Promise<{ bans: StaffBan[]; ipBans: StaffIpBan[] }> {
	const ipRows = await db
		.collection<StoredIpBan>(IP_BANS)
		.find(inForceAt(now))
		.sort({ at: -1 })
		.limit(LIST_MAX)
		.toArray();
	noteFull("IP bans", ipRows.length);
	const withIpBan = new Set(ipRows.map((row) => row.steamId));
	const rows = await db
		.collection<StoredBan>(BANS)
		.find(inForceAt(now))
		.sort({ at: -1 })
		.limit(LIST_MAX)
		.toArray();
	noteFull("bans", rows.length);
	const bans = new Map<string, StaffBan>();
	for (const row of rows) {
		bans.set(row.steamId, {
			...bothHave(row),
			steamId: row.steamId,
			waitsForIp: row.withIp === true && !withIpBan.has(row.steamId),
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
			demo: row?.demo ?? null,
			detection: row?.detection ?? null,
			expiresAt: ban.expiresAt?.toISOString() ?? null,
			name: row?.name ?? ban.name,
			reason: ban.reason,
			servers: [STAFF_ALL_SERVERS],
			source: "site",
			steamId: ban.steamId,
			waitsForIp: row?.waitsForIp ?? false,
		});
	}
	const newest = (a: { at: string }, b: { at: string }) =>
		b.at.localeCompare(a.at);
	return {
		bans: [...bans.values()].sort(newest),
		ipBans: ipRows
			.map(
				(row): StaffIpBan => ({
					...bothHave(row),
					id: row.id,
					ip: row.ip,
					steamId: row.steamId,
				})
			)
			.sort(newest),
	};
}
