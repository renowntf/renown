// Server staff: who is an admin on the game servers and who is banned from
// them. The site's database is the one list; every game server fetches it
// with the staff_sync plugin (game/tf/addons/sourcemod/scripting/staff_sync.sp)
// and nobody edits admins_simple.ini by hand. The same API shape serves
// titan.tf (Shared/staff-sync-spec.md).
//
// Game servers, with the sync token:
//   GET  /api/game/staff?server=<id>   admins and the bans for that server
//   POST /api/game/staff/bans          a ban or unban typed in game, or StAC's
// Accounts with the site's `admin` role only (403 for anyone else, signed
// out too); changing admins takes an owner or admin (staffMay below):
//   GET    /api/renown/admin/staff             the staff view
//   POST   /api/renown/admin/staff/admins      adds or changes an admin, or only adds
//   DELETE /api/renown/admin/staff/admins/:steamId
//   POST   /api/renown/admin/staff/bans        bans a Steam ID
//   DELETE /api/renown/admin/staff/bans/:steamId
// IP bans and StAC's automatic bans: staff-ip.ts.
//
// This file imports nothing but small helpers, so the API and the site keep
// one copy.

import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";
import {
	parseStaffIpBan,
	STAFF_BAN_SOURCES,
	type StaffBanSource,
	type StaffIpBan,
} from "./staff-ip";

/** A SteamID64 of a personal account: 7656119..., newer ones 7656120... */
export const STAFF_STEAM_ID = /^76561(?:19|20)[0-9]{10}$/;
/** SourceMod admin flag letters (a to t, and z for root). */
export const STAFF_FLAGS = /^[a-tz]{1,21}$/;
export const STAFF_NAME_MAX = 32;
export const STAFF_REASON_MAX = 120;
/** "All servers" in a list of server ids. */
export const STAFF_ALL_SERVERS = "*";
/** A game server asks again after this many seconds. */
export const STAFF_REFRESH_SECONDS = 60;
/** A server whose last good sync is older than this is flagged for staff. */
export const STAFF_SYNC_STALE_MS = 10 * 60_000;
/** Log entries the staff view lists at most. */
export const STAFF_LOG_MAX = 50;
/** The longest timed ban, in minutes (one year). Longer is permanent. */
export const STAFF_BAN_MAX_MINUTES = 525_600;

export const SERVER_STAFF_ROLES = ["owner", "admin", "moderator"] as const;
export type ServerStaffRole = (typeof SERVER_STAFF_ROLES)[number];

/** The flags and immunity each role starts with; both stay editable. */
export const STAFF_ROLE_PRESETS: Readonly<
	Record<ServerStaffRole, { flags: string; immunity: number; label: string }>
> = {
	admin: { flags: "bcdefgjk", immunity: 80, label: "Admin" },
	moderator: { flags: "bcejk", immunity: 50, label: "Moderator" },
	owner: { flags: "z", immunity: 100, label: "Owner" },
};

/** What each SourceMod flag letter allows, for the staff page. */
export const STAFF_FLAG_LABELS: Readonly<Record<string, string>> = {
	a: "Reserved slot",
	b: "Generic admin",
	c: "Kick",
	d: "Ban",
	e: "Unban",
	f: "Slay",
	g: "Change map",
	h: "Change cvars",
	i: "Exec configs",
	j: "Chat",
	k: "Votes",
	l: "Password",
	m: "RCON",
	n: "Cheat commands",
	o: "Custom 1",
	p: "Custom 2",
	q: "Custom 3",
	r: "Custom 4",
	s: "Custom 5",
	t: "Custom 6",
	z: "Root (everything)",
};

/** The lengths the ban form offers, in minutes; null is permanent. */
export const STAFF_BAN_PRESETS: readonly {
	label: string;
	minutes: number | null;
}[] = [
	{ label: "1 hour", minutes: 60 },
	{ label: "1 day", minutes: 1440 },
	{ label: "7 days", minutes: 10_080 },
	{ label: "30 days", minutes: 43_200 },
	{ label: "Permanent", minutes: null },
];

/** Who did something on the staff page or in game. */
export interface StaffActor {
	id: string;
	name: string;
}

/** An admin as the staff page lists it. */
export interface StaffAdmin {
	addedBy: string | null;
	flags: string;
	immunity: number;
	name: string;
	role: ServerStaffRole;
	/** ["*"] for every server, or server ids. */
	servers: string[];
	/** An account with the site's admin role: only an owner changes its row. */
	siteAdmin?: boolean;
	/** "site": an account with the site's admin role, an owner until put on the list. */
	source: "list" | "site";
	steamId: string;
	updatedAt: string | null;
}

/** A ban in force, as the staff page lists it. */
export interface StaffBan {
	at: string;
	by: string;
	/** The SourceTV recording StAC named, if the server was recording. */
	demo: string | null;
	/** What StAC saw, when it made the ban. */
	detection: string | null;
	/** null: permanent. */
	expiresAt: string | null;
	name: string;
	reason: string;
	servers: string[];
	source: StaffBanSource;
	steamId: string;
	/** Their IP is to be banned too, once a game server sees them. */
	waitsForIp: boolean;
}

export interface StaffServer {
	id: string;
	label: string;
	/** The last time the server fetched the list, or null for never. */
	lastSyncAt: string | null;
	stale: boolean;
}

export const STAFF_LOG_ACTIONS = [
	"admin-add",
	"admin-edit",
	"admin-remove",
	"ban",
	"ban-ip",
	"unban",
] as const;
export type StaffLogAction = (typeof STAFF_LOG_ACTIONS)[number];

export const STAFF_LOG_LABELS: Readonly<Record<StaffLogAction, string>> = {
	"admin-add": "Added admin",
	"admin-edit": "Changed admin",
	"admin-remove": "Removed admin",
	ban: "Banned",
	"ban-ip": "Banned the IP of",
	unban: "Unbanned",
};

export interface StaffLogEntry {
	action: StaffLogAction;
	at: string;
	by: string;
	detail: string;
	/** "game" when it was typed in game. */
	from: "game" | "web";
	id: string;
	/** A ban of an IP alone has no Steam ID (""). */
	target: { ip?: string; name: string; steamId: string };
}

/**
 * The signed-in admin. Their staff role is their row's on the list; a site
 * admin who is not on it is an owner.
 */
export interface StaffViewer {
	flags: string;
	name: string;
	role: ServerStaffRole;
	/** null: no Steam account linked, so no admin in game. */
	steamId: string | null;
}

/** GET /api/renown/admin/staff. */
export interface StaffAnswer {
	admins: StaffAdmin[];
	bans: StaffBan[];
	ipBans: StaffIpBan[];
	log: StaffLogEntry[];
	servers: StaffServer[];
	you: StaffViewer;
}

/** What a staff member may do on the staff page. */
export type StaffPower = "ban" | "manage" | "unban" | "view";

function hasFlag(flags: string, letter: string): boolean {
	return flags.includes("z") || flags.includes(letter);
}

/**
 * Owners and admins add, change and remove admins; banning and lifting bans
 * follow the SourceMod flags (d ban, e unban, z everything), as in game.
 */
export function staffMay(
	viewer: Pick<StaffViewer, "flags" | "role">,
	power: StaffPower
): boolean {
	switch (power) {
		case "view":
			return true;
		case "manage":
			return viewer.role === "owner" || viewer.role === "admin";
		case "ban":
			return viewer.role === "owner" || hasFlag(viewer.flags, "d");
		default:
			return viewer.role === "owner" || hasFlag(viewer.flags, "e");
	}
}

/**
 * Whether the viewer may add, change or remove this admin: owners anyone,
 * admins everyone but owners, root (flag z) and site admins.
 */
export function staffMayChange(
	viewer: Pick<StaffViewer, "flags" | "role">,
	target: Pick<StaffAdmin, "flags" | "role" | "siteAdmin">
): boolean {
	if (!staffMay(viewer, "manage")) {
		return false;
	}
	return (
		viewer.role === "owner" ||
		!(
			target.role === "owner" ||
			target.flags.includes("z") ||
			target.siteAdmin === true
		)
	);
}

/** The body of POST /api/renown/admin/staff/admins. */
export interface StaffAdminRequest {
	/** Only add them: 409 when they are on the list already. */
	add?: true;
	flags: string;
	/** An edit: the entry's `updatedAt` it was made from. 409 when somebody
	 * changed or removed the entry since. */
	from?: string;
	immunity: number;
	name: string;
	role: ServerStaffRole;
	servers: string[];
	steamId: string;
}

/** The body of POST /api/renown/admin/staff/bans: a Steam ID, an IP or both. */
export interface StaffBanRequest {
	ip?: string;
	/** null: permanent. */
	minutes: number | null;
	/** Optional: the account's or an admin's name is used when it has one. */
	name?: string;
	/** The `at` of the longer or wider ban this one replaces. */
	over?: string;
	reason: string;
	servers: string[];
	steamId?: string;
	/** Also ban the account's IP, as soon as a game server sees them. */
	withIp?: boolean;
}

/** "Every server", or the labels of the servers named. */
export function staffServersWords(
	servers: readonly string[],
	labelOf: (id: string) => string
): string {
	return servers.includes(STAFF_ALL_SERVERS)
		? "Every server"
		: servers.map(labelOf).join(", ");
}

/** Sorted flag letters with no repeats, as SourceMod prints them. */
export function staffFlags(flags: string): string {
	return [...new Set(flags.toLowerCase())].sort().join("");
}

/** The list of server ids as stored: ["*"] when "*" is in it. */
export function staffServers(servers: readonly string[]): string[] {
	return servers.includes(STAFF_ALL_SERVERS)
		? [STAFF_ALL_SERVERS]
		: [...new Set(servers)].sort();
}

function text(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

function textList(value: unknown): string[] | null {
	return Array.isArray(value) && value.every((item) => typeof item === "string")
		? (value as string[])
		: null;
}

function parseAdmin(value: unknown): StaffAdmin | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	const name = text(value.name);
	const flags = text(value.flags);
	const servers = textList(value.servers);
	const role = SERVER_STAFF_ROLES.find((entry) => entry === value.role);
	if (
		!(steamId && name !== null && flags && servers && role) ||
		typeof value.immunity !== "number" ||
		(value.source !== "list" && value.source !== "site")
	) {
		return null;
	}
	return {
		addedBy: playerNameText(value.addedBy),
		flags,
		immunity: value.immunity,
		name: playerNameText(name) ?? steamId,
		role,
		servers,
		siteAdmin: value.siteAdmin === true,
		source: value.source,
		steamId,
		updatedAt: text(value.updatedAt),
	};
}

function parseBan(value: unknown): StaffBan | null {
	if (!isRecord(value)) {
		return null;
	}
	const steamId = text(value.steamId);
	const servers = textList(value.servers);
	const at = text(value.at);
	const source = STAFF_BAN_SOURCES.find((entry) => entry === value.source);
	if (
		!(steamId && servers && at && source) ||
		(value.expiresAt !== null && typeof value.expiresAt !== "string")
	) {
		return null;
	}
	return {
		at,
		by: playerNameText(value.by) ?? "",
		demo: text(value.demo),
		detection: text(value.detection),
		expiresAt: value.expiresAt,
		name: playerNameText(value.name) ?? steamId,
		reason: text(value.reason) ?? "",
		servers,
		source,
		steamId,
		waitsForIp: value.waitsForIp === true,
	};
}

function parseServer(value: unknown): StaffServer | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	if (
		!id ||
		(value.lastSyncAt !== null && typeof value.lastSyncAt !== "string")
	) {
		return null;
	}
	return {
		id,
		label: text(value.label) ?? id,
		lastSyncAt: value.lastSyncAt,
		stale: value.stale === true,
	};
}

function parseLog(value: unknown): StaffLogEntry | null {
	if (!(isRecord(value) && isRecord(value.target))) {
		return null;
	}
	const id = text(value.id);
	const at = text(value.at);
	const action = STAFF_LOG_ACTIONS.find((entry) => entry === value.action);
	const steamId = text(value.target.steamId) ?? "";
	const ip = text(value.target.ip);
	if (!(id && at && action && (steamId || ip))) {
		return null;
	}
	return {
		action,
		at,
		by: playerNameText(value.by) ?? "",
		detail: text(value.detail) ?? "",
		from: value.from === "game" ? "game" : "web",
		id,
		target: {
			...(ip ? { ip } : {}),
			name: playerNameText(value.target.name) ?? steamId,
			steamId,
		},
	};
}

function parseViewer(value: unknown): StaffViewer | null {
	if (!isRecord(value)) {
		return null;
	}
	const name = text(value.name);
	const flags = text(value.flags);
	const role = SERVER_STAFF_ROLES.find((entry) => entry === value.role);
	if (name === null || flags === null || !role) {
		return null;
	}
	return {
		flags,
		name: playerNameText(name) ?? "",
		role,
		steamId: text(value.steamId),
	};
}

function list<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
	return Array.isArray(value)
		? value.flatMap((item) => {
				const parsed = parse(item);
				return parsed ? [parsed] : [];
			})
		: [];
}

/** The staff view as the API sends it, or null when it is not one. */
export function parseStaffAnswer(value: unknown): StaffAnswer | null {
	if (
		!(
			isRecord(value) &&
			Array.isArray(value.admins) &&
			Array.isArray(value.bans) &&
			Array.isArray(value.servers) &&
			Array.isArray(value.log)
		)
	) {
		return null;
	}
	const you = parseViewer(value.you);
	if (!you) {
		return null;
	}
	return {
		admins: list(value.admins, parseAdmin),
		bans: list(value.bans, parseBan),
		ipBans: list(value.ipBans, parseStaffIpBan),
		log: list(value.log, parseLog),
		servers: list(value.servers, parseServer),
		you,
	};
}
