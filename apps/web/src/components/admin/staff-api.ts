"use client";

// The staff page's calls (game-data staff.ts), through the chat's helper so
// both send the session cookie and read errors the same way. The API checks
// the admin role on every one.

import {
	parseBanRefusal,
	parseStaffAnswer,
	type StaffAdminRequest,
	type StaffAnswer,
	type StaffBanRequest,
	type StaffBanStanding,
} from "@renown/game-data";

import { type ChatResult, ask, askOver, liftQuery } from "../chat/chat-api";

const UNAVAILABLE = "Staff lists are not available right now";

export function readStaff(
	signal?: AbortSignal
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		"/api/renown/admin/staff",
		{ signal },
		parseStaffAnswer,
		UNAVAILABLE
	);
}

export function saveStaffAdmin(
	admin: StaffAdminRequest
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		"/api/renown/admin/staff/admins",
		{ body: admin, method: "POST" },
		parseStaffAnswer,
		"The admin was not saved"
	);
}

export function removeStaffAdmin(
	steamId: string
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		`/api/renown/admin/staff/admins/${encodeURIComponent(steamId)}`,
		{ method: "DELETE" },
		parseStaffAnswer,
		"The admin was not removed"
	);
}

/** Bans. Refused while a longer or wider ban is in force: `standing` is that
 * one, and a second call with its time as `over` replaces it. */
export function banStaffTarget(ban: StaffBanRequest): Promise<{
	result: ChatResult<StaffAnswer>;
	standing: StaffBanStanding | null;
}> {
	return askOver(
		"/api/renown/admin/staff/bans",
		ban,
		parseStaffAnswer,
		"The ban was not saved",
		parseBanRefusal
	);
}

/** Lifts the IP ban made `at`, by its id, so no address is in a request's
 * path. */
export function liftStaffIpBan(
	id: string,
	at: string | undefined
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		`/api/renown/admin/staff/ip-bans/${encodeURIComponent(id)}${liftQuery(at)}`,
		{ method: "DELETE" },
		parseStaffAnswer,
		"The ban was not lifted"
	);
}

/** Lifts the ban made `at`. */
export function liftStaffBan(
	steamId: string,
	at: string | undefined
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		`/api/renown/admin/staff/bans/${encodeURIComponent(steamId)}${liftQuery(at)}`,
		{ method: "DELETE" },
		parseStaffAnswer,
		"The ban was not lifted"
	);
}
