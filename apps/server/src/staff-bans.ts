import { randomUUID } from "node:crypto";
import {
	STAFF_ALL_SERVERS,
	type StaffActor,
	staffServers,
} from "@renown/game-data";
import type { Db } from "mongodb";

import {
	BANS,
	IP_BANS,
	inForce,
	ipBanKey,
	type StoredBan,
	type StoredIpBan,
} from "./staff-ban-store";
import { isStaffOwner, LOG, type StoredLog } from "./staff-store";
import { type StoredUser, userName, userOfSteamId } from "./staff-users";
import { nameOfSteamId, serversDetail, writeLog } from "./staff-writes";
import { storedUserIds } from "./steam-account";

// Bans and unbans of a Steam ID, an IP or both: from the staff page, typed in
// game, or made by StAC. Each is written to the log, which also wakes the game
// servers waiting for a change.

/** Who changed what, from where. */
export interface StaffChange {
	actor: StaffActor;
	from: "game" | "web";
	now: Date;
	/** Added to the log's detail, like ", typed on teufort-01". */
	where?: string;
	/** The game server's own id of the ban, so one sent twice counts once. */
	key?: string;
}

export interface StaffBanInput {
	/** At least one of steamId and ip. */
	steamId: string | null;
	ip: string | null;
	/** Ban the account's IP too, when a game server sees it. */
	withIp?: boolean;
	name?: string;
	reason: string;
	/** null: permanent. */
	expiresAt: Date | null;
	servers: string[];
	/** Set for a ban StAC made. */
	stac?: { demo: string | null; detection: string | null };
}

type BanFields = Pick<
	StoredBan,
	| "at"
	| "by"
	| "demo"
	| "detection"
	| "expiresAt"
	| "name"
	| "reason"
	| "servers"
	| "source"
>;

async function saveIpBan(
	db: Db,
	ip: string,
	steamId: string | null,
	fields: BanFields
): Promise<void> {
	const _id = ipBanKey(ip, steamId);
	await db
		.collection<StoredIpBan>(IP_BANS)
		.updateOne(
			{ _id },
			{ $set: { ...fields, ip, steamId }, $setOnInsert: { id: randomUUID() } },
			{ upsert: true }
		);
}

async function ipBansOf(db: Db, steamId: string): Promise<StoredIpBan[]> {
	return await db
		.collection<StoredIpBan>(IP_BANS)
		.find({ steamId })
		.limit(100)
		.toArray();
}

/**
 * Lifts the site ban a ban on every server made, before a ban on fewer
 * servers takes its row. The account's ban is that row's only when its reason
 * and its end are the row's; a site ban made any other way stays.
 */
async function liftListedSiteBan(db: Db, steamId: string): Promise<void> {
	const before = await db.collection<StoredBan>(BANS).findOne({ _id: steamId });
	if (!before?.servers.includes(STAFF_ALL_SERVERS)) {
		return;
	}
	const user = await userOfSteamId(db, steamId);
	if (user) {
		await db.collection<StoredUser>("user").updateOne(
			{
				_id: user._id,
				banExpires: before.expiresAt,
				banReason: before.reason,
				banned: true,
			},
			{ $set: { banExpires: null, banReason: null, banned: false } }
		);
	}
}

/** Bans a site account and signs it out. */
async function banSiteAccount(
	db: Db,
	userId: string,
	{ expiresAt, reason }: Pick<BanFields, "expiresAt" | "reason">
): Promise<void> {
	const ids = storedUserIds(userId);
	await db
		.collection<StoredUser>("user")
		.updateOne(
			{ _id: { $in: ids } },
			{ $set: { banExpires: expiresAt, banReason: reason, banned: true } }
		);
	await db.collection("session").deleteMany({ userId: { $in: ids } });
}

/**
 * Puts a Steam ID's ban on every server on the site account that is about to
 * get that Steam ID: a new account, or one that connects it. The reason and
 * the end are the ban's own, so lifting the ban lifts it here too.
 */
export async function carryStaffBan(
	db: Db,
	{ steamId, userId }: { steamId: string; userId: string },
	now: Date
): Promise<void> {
	const ban = await db.collection<StoredBan>(BANS).findOne({ _id: steamId });
	if (ban?.servers.includes(STAFF_ALL_SERVERS) && inForce(ban.expiresAt, now)) {
		await banSiteAccount(db, userId, ban);
	}
}

async function banAccount(
	db: Db,
	steamId: string,
	withIp: boolean,
	fields: BanFields
): Promise<void> {
	if (!fields.servers.includes(STAFF_ALL_SERVERS)) {
		await liftListedSiteBan(db, steamId);
	}
	await db
		.collection<StoredBan>(BANS)
		.updateOne(
			{ _id: steamId },
			{ $set: { ...fields, steamId, withIp } },
			{ upsert: true }
		);
	// The IPs already banned with this account end when it does.
	await Promise.all(
		(await ipBansOf(db, steamId)).map((row) =>
			saveIpBan(db, row.ip, steamId, fields)
		)
	);
	if (!fields.servers.includes(STAFF_ALL_SERVERS)) {
		return;
	}
	const user = await userOfSteamId(db, steamId);
	if (user) {
		await banSiteAccount(db, String(user._id), fields);
	}
}

function lengthWords(expiresAt: Date | null, now: Date): string {
	return expiresAt === null
		? "Permanent"
		: `${Math.ceil((expiresAt.getTime() - now.getTime()) / 60_000)} min`;
}

/**
 * Bans a Steam ID, an IP or both. A ban of a Steam ID on every server also
 * bans its site account and signs it out; an account that gets the Steam ID
 * later is banned then (carryStaffBan).
 *
 * The staff page refuses a ban of an owner. A game server has nobody to tell,
 * so one it sends is only written to the log. False when nobody was banned.
 */
export async function banStaff(
	db: Db,
	ban: StaffBanInput,
	{ actor, from, key, now, where = "" }: StaffChange
): Promise<boolean> {
	const { ip, steamId } = ban;
	const refused =
		from === "game" && steamId !== null && (await isStaffOwner(db, steamId));
	if (key && (await db.collection<StoredLog>(LOG).findOne({ _id: key }))) {
		return !refused;
	}
	const servers = staffServers(ban.servers);
	const name = steamId
		? await nameOfSteamId(db, steamId, ban.name)
		: ban.name?.trim() || "";
	const fields: BanFields = {
		at: now,
		by: actor,
		demo: ban.stac?.demo ?? null,
		detection: ban.stac?.detection ?? null,
		expiresAt: ban.expiresAt,
		name,
		reason: ban.reason,
		servers,
		source: ban.stac ? "stac" : from,
	};
	if (steamId && !refused) {
		await banAccount(db, steamId, ban.withIp === true, fields);
	}
	if (ip && !refused) {
		await saveIpBan(db, ip, steamId, fields);
	}
	const seen = [
		ban.reason,
		ban.stac?.detection,
		ban.stac?.demo ? `Demo ${ban.stac.demo}` : null,
		steamId && ban.withIp && !ip ? "Their IP too, when they next join" : null,
	].filter(Boolean);
	await writeLog(
		db,
		{
			action: "ban",
			at: now,
			by: actor,
			detail: `${refused ? "Not applied, an owner cannot be banned. " : ""}${lengthWords(ban.expiresAt, now)}, ${serversDetail(servers)}${where}: ${seen.join(". ")}`,
			from,
			target: { ...(ip ? { ip } : {}), name, steamId: steamId ?? "" },
		},
		key
	);
	return !refused;
}

/**
 * The IP of an account banned with its IP, from the first game server that saw
 * them. False when no ban waits for one.
 */
export async function addStaffIp(
	db: Db,
	steamId: string,
	ip: string,
	now: Date,
	where: string
): Promise<boolean> {
	const row = await db.collection<StoredBan>(BANS).findOne({ _id: steamId });
	if (!(row?.withIp && inForce(row.expiresAt, now))) {
		return false;
	}
	if ((await ipBansOf(db, steamId)).length > 0) {
		return false;
	}
	const { at, by, demo, detection, expiresAt, name, reason, servers, source } =
		row;
	await saveIpBan(db, ip, steamId, {
		at,
		by,
		demo: demo ?? null,
		detection: detection ?? null,
		expiresAt,
		name,
		reason,
		servers,
		source,
	});
	await writeLog(db, {
		action: "ban-ip",
		at: now,
		by,
		detail: where.replace(/^, /, ""),
		from: "game",
		target: { ip, name, steamId },
	});
	return true;
}

/**
 * Lifts the ban of a Steam ID: on the list, on the site account and on every
 * IP banned with it. False when there was none.
 */
export async function unbanStaff(
	db: Db,
	steamId: string,
	{ actor, from, now, where = "" }: StaffChange
): Promise<boolean> {
	const bans = db.collection<StoredBan>(BANS);
	const row = await bans.findOne({ _id: steamId });
	const ips = await ipBansOf(db, steamId);
	const user = await userOfSteamId(db, steamId);
	const siteBanned = user?.banned === true;
	if (!(row || siteBanned || ips.length > 0)) {
		return false;
	}
	await db.collection<StoredIpBan>(IP_BANS).deleteMany({ steamId });
	await bans.deleteOne({ _id: steamId });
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
			...(ips.length > 0
				? { ip: ips.map((entry) => entry.ip).join(", ") }
				: {}),
			name: row?.name || (user ? userName(user) : "") || steamId,
			steamId,
		},
	});
	return true;
}

/** Lifts one IP ban, with the account it belongs to. */
async function liftIpRow(
	db: Db,
	row: StoredIpBan,
	change: StaffChange
): Promise<void> {
	if (row.steamId) {
		await unbanStaff(db, row.steamId, change);
		return;
	}
	await db.collection<StoredIpBan>(IP_BANS).deleteOne({ _id: row._id });
	await writeLog(db, {
		action: "unban",
		at: change.now,
		by: change.actor,
		detail: (change.where ?? "").replace(/^, /, ""),
		from: change.from,
		target: { ip: row.ip, name: row.name, steamId: "" },
	});
}

/** Lifts every ban of an IP (sm_unban). False when there was none. */
export async function unbanStaffIp(
	db: Db,
	ip: string,
	change: StaffChange
): Promise<boolean> {
	const rows = await db
		.collection<StoredIpBan>(IP_BANS)
		.find({ ip })
		.limit(100)
		.toArray();
	for (const row of rows) {
		// biome-ignore lint/performance/noAwaitInLoops: one log entry after the other.
		await liftIpRow(db, row, change);
	}
	return rows.length > 0;
}

/** Lifts the IP ban the staff page names by its id. */
export async function unbanStaffIpById(
	db: Db,
	id: string,
	change: StaffChange
): Promise<boolean> {
	const row = await db.collection<StoredIpBan>(IP_BANS).findOne({ id });
	if (!row) {
		return false;
	}
	await liftIpRow(db, row, change);
	return true;
}
