// IP bans and StAC's automatic bans, next to the account bans of staff.ts.
//
// Only accounts with the site's `admin` role and the game servers ever get an
// IP address from the API: it is on no public page, in no log of a game
// client and in no address of a request.
//
//   POST   /api/renown/admin/staff/bans           {ip}, or {steamId, withIp}
//   DELETE /api/renown/admin/staff/ip-bans/:id    lifts an IP ban by its id
//
// A ban of an account and its IP often starts without the IP: staff know the
// Steam ID only. The first game server that sees the account sends the IP
// (action "add-ip"), and the site adds a ban of it that ends with the
// account's.

import { playerNameText } from "./chat";
import { isRecord } from "./lib/numbers";

/** The reason a player sees for a ban StAC made; what it saw is for staff. */
export const STAFF_STAC_REASON = "Cheating (caught by StAC)";
export const STAFF_STAC_NAME = "StAC";

/** Where a ban came from. "site": a ban on the site account itself. */
export const STAFF_BAN_SOURCES = ["game", "site", "stac", "web"] as const;
export type StaffBanSource = (typeof STAFF_BAN_SOURCES)[number];

const IPV4 = /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/;

/**
 * An IPv4 address a player can have, or null. Never this machine (127.*), no
 * address, a link-local one (169.254.*, which Steam's relay also uses for
 * every player behind it) or multicast.
 */
export function staffIp(value: string): string | null {
	const ip = value.trim();
	if (!IPV4.test(ip)) {
		return null;
	}
	const [first = 0, second = 0, ...rest] = ip.split(".").map(Number);
	if ([first, second, ...rest].some((part) => part > 255)) {
		return null;
	}
	const unusable =
		first === 0 ||
		first === 127 ||
		first >= 224 ||
		(first === 169 && second === 254);
	return unusable ? null : ip;
}

/** An IP ban in force, as the staff page lists it. */
export interface StaffIpBan {
	at: string;
	by: string;
	/** The SourceTV recording StAC named, if the server was recording. */
	demo: string | null;
	/** What StAC saw, when it made the ban. */
	detection: string | null;
	/** null: permanent. */
	expiresAt: string | null;
	/** What a lift names: the address stays out of every request's path. */
	id: string;
	ip: string;
	name: string;
	reason: string;
	servers: string[];
	source: StaffBanSource;
	/** The banned account it belongs to, or null for a ban of the IP alone. */
	steamId: string | null;
}

function text(value: unknown): string | null {
	return typeof value === "string" ? value : null;
}

export function parseStaffIpBan(value: unknown): StaffIpBan | null {
	if (!isRecord(value)) {
		return null;
	}
	const id = text(value.id);
	const ip = text(value.ip);
	const at = text(value.at);
	const source = STAFF_BAN_SOURCES.find((entry) => entry === value.source);
	const { servers } = value;
	if (
		!(
			id &&
			ip &&
			at &&
			source &&
			Array.isArray(servers) &&
			servers.every((item): item is string => typeof item === "string")
		) ||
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
		id,
		ip,
		name: playerNameText(value.name) ?? "",
		reason: text(value.reason) ?? "",
		servers,
		source,
		steamId: text(value.steamId),
	};
}

const STAC_PREFIX = /^\[StAC\]\s*(?:Banned for\s+)?/i;
const STAC_DEMO = /\.?\s*Demo file:\s*(.*)$/i;

/**
 * What StAC saw and the demo it names, from the reason it bans with:
 * "[StAC] Banned for 5 fake angle detections. Demo file: auto-1.dem".
 */
export function readStacReason(reason: string): {
	demo: string | null;
	detection: string | null;
} {
	const line = reason.replace(/\s+/g, " ").trim().replace(STAC_PREFIX, "");
	const demo = STAC_DEMO.exec(line)?.[1]?.trim() || null;
	const detection = line.replace(STAC_DEMO, "").trim() || null;
	return { demo, detection };
}
