import {
	type AdminPlayer,
	isBannedNow,
	PLAYER_LINKS,
	type PlayerLink,
	STAFF_ALL_SERVERS,
	staffRoleOf,
} from "@renown/game-data";
import type { Db, ObjectId } from "mongodb";

import { CHAT_MUTES, type StoredChatMute } from "./chat/chat-moderation-store";
import { passUntil } from "./pass-store";
import { latestServerProgress } from "./progress-reads";
import { type StoredBan, staffBanOf } from "./staff-ban-store";
import { storedUserIds } from "./steam-account";
import { steamAvatar } from "./steam-avatar";

// The player lookup of the admin portal (routes/admin-portal.ts): a merc by
// Steam ID or by part of their name, with the ways into the account, the
// role, a Renown Pass, a ban or a chat mute in force and the newest game a
// server reported. Never the email address or anything a merc did not show on their
// profile.

const STEAM_ID = /^[0-9]{17}$/;
/** The most mercs one name search answers. */
export const PLAYER_SEARCH_MAX = 20;
/** The most sign-in methods one account can have, for the account read. */
const LINKS_PER_USER = 8;

interface StoredUser {
	_id: string | ObjectId;
	banExpires?: unknown;
	banned?: unknown;
	createdAt?: unknown;
	image?: unknown;
	name?: unknown;
	role?: unknown;
}

interface StoredAccount {
	accountId?: unknown;
	providerId?: unknown;
	userId?: string | ObjectId;
}

/** Better Auth's provider ids, as the lookup names them. */
const LINK_OF: Readonly<Record<string, PlayerLink>> = {
	credential: "email",
	discord: "discord",
	github: "github",
	steam: "steam",
};

const escapeRegex = (text: string): string =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isoOf = (value: unknown): string | null =>
	value instanceof Date && Number.isFinite(value.getTime())
		? value.toISOString()
		: null;

async function usersFor(db: Db, query: string): Promise<StoredUser[]> {
	const users = db.collection<StoredUser>("user");
	if (!STEAM_ID.test(query)) {
		return users
			.find({ name: new RegExp(escapeRegex(query), "i") })
			.limit(PLAYER_SEARCH_MAX)
			.toArray();
	}
	const account = await db
		.collection<StoredAccount>("account")
		.findOne({ accountId: query, providerId: "steam" });
	if (!account?.userId) {
		return [];
	}
	const user = await users.findOne({
		_id: { $in: storedUserIds(String(account.userId)) },
	});
	return user ? [user] : [];
}

async function muteOf(
	db: Db,
	steamId: string | null,
	now: number
): Promise<AdminPlayer["chatMute"]> {
	if (!steamId) {
		return null;
	}
	const mute = await db
		.collection<StoredChatMute>(CHAT_MUTES)
		.findOne({ _id: steamId });
	// MongoDB removes an ended mute in its own time; one may still be there.
	if (!mute || (mute.until && mute.until.getTime() <= now)) {
		return null;
	}
	return {
		at: mute.at.toISOString(),
		by: mute.by.name,
		reason: mute.reason,
		until: mute.until ? mute.until.toISOString() : null,
	};
}

/** The site's own ban, or one of the game servers: every one or some. */
function bannedBy(
	siteBan: boolean,
	ban: StoredBan | null
): Pick<AdminPlayer, "banned" | "bannedOn"> {
	return !siteBan && ban && !ban.servers.includes(STAFF_ALL_SERVERS)
		? { banned: true, bannedOn: ban.servers }
		: { banned: siteBan || ban !== null };
}

async function passOf(
	db: Db,
	steamId: string | null,
	now: number
): Promise<AdminPlayer["pass"]> {
	const until = steamId ? await passUntil(db, steamId, new Date(now)) : null;
	return until ? { until: until.toISOString() } : null;
}

async function lastGameOf(
	db: Db,
	steamId: string | null
): Promise<AdminPlayer["lastGame"]> {
	const progress = steamId ? await latestServerProgress(db, steamId) : null;
	const at = isoOf(progress?.syncedAt);
	return at ? { at, serverId: progress?.serverId ?? null } : null;
}

async function playerOf(
	db: Db,
	user: StoredUser,
	accounts: readonly StoredAccount[],
	now: number
): Promise<AdminPlayer> {
	const steam = accounts.find(
		(account) =>
			account.providerId === "steam" &&
			typeof account.accountId === "string" &&
			STEAM_ID.test(account.accountId)
	);
	const steamId = steam ? String(steam.accountId) : null;
	const linked = new Set(
		accounts.flatMap((account) => LINK_OF[String(account.providerId)] ?? [])
	);
	const ban = steamId ? await staffBanOf(db, steamId, new Date(now)) : null;
	return {
		...bannedBy(isBannedNow(user, now), ban),
		chatMute: await muteOf(db, steamId, now),
		image: steamAvatar(user.image),
		joinedAt: isoOf(user.createdAt),
		lastGame: await lastGameOf(db, steamId),
		links: PLAYER_LINKS.filter((link) => linked.has(link)),
		name: typeof user.name === "string" ? user.name : "",
		pass: await passOf(db, steamId, now),
		role: staffRoleOf(user.role),
		steamId,
		userId: String(user._id),
	};
}

/** A merc without a site account whom a game server, a ban or a mute names. */
async function withoutAccount(
	db: Db,
	steamId: string,
	now: number
): Promise<AdminPlayer | null> {
	const [ban, lastGame, chatMute, mute, pass] = await Promise.all([
		staffBanOf(db, steamId, new Date(now)),
		lastGameOf(db, steamId),
		muteOf(db, steamId, now),
		db.collection<StoredChatMute>(CHAT_MUTES).findOne({ _id: steamId }),
		passOf(db, steamId, now),
	]);
	if (!(ban || lastGame || chatMute)) {
		return null;
	}
	return {
		...bannedBy(false, ban),
		chatMute,
		image: null,
		joinedAt: null,
		lastGame,
		links: [],
		name: mute?.name ?? ban?.name ?? "",
		pass,
		role: null,
		steamId,
		userId: null,
	};
}

/** The mercs a staff search finds: by exact Steam ID, or by name. */
export async function searchPlayers(
	db: Db,
	query: string,
	now: number
): Promise<AdminPlayer[]> {
	const users = await usersFor(db, query);
	if (users.length === 0) {
		const merc = STEAM_ID.test(query)
			? await withoutAccount(db, query, now)
			: null;
		return merc ? [merc] : [];
	}
	const ids = users.map((user) => String(user._id));
	const accounts = await db
		.collection<StoredAccount>("account")
		.find({ userId: { $in: ids.flatMap(storedUserIds) } })
		.limit(ids.length * LINKS_PER_USER)
		.toArray();
	return Promise.all(
		users.map((user) =>
			playerOf(
				db,
				user,
				accounts.filter(
					(account) => String(account.userId) === String(user._id)
				),
				now
			)
		)
	);
}
