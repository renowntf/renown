"use client";

// The staff page's calls (game-data staff.ts), through the chat's helper so
// both send the session cookie and read errors the same way. The API checks
// the admin role on every one.

import {
	parseStaffAnswer,
	type StaffAdminRequest,
	type StaffAnswer,
	type StaffBanRequest,
} from "@renown/game-data";

import { type ChatResult, ask } from "../chat/chat-api";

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

export function banStaffTarget(
	ban: StaffBanRequest
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		"/api/renown/admin/staff/bans",
		{ body: ban, method: "POST" },
		parseStaffAnswer,
		"The ban was not saved"
	);
}

/** Lifts an IP ban by its id, so no address is in a request's path. */
export function liftStaffIpBan(id: string): Promise<ChatResult<StaffAnswer>> {
	return ask(
		`/api/renown/admin/staff/ip-bans/${encodeURIComponent(id)}`,
		{ method: "DELETE" },
		parseStaffAnswer,
		"The ban was not lifted"
	);
}

export function liftStaffBan(
	steamId: string
): Promise<ChatResult<StaffAnswer>> {
	return ask(
		`/api/renown/admin/staff/bans/${encodeURIComponent(steamId)}`,
		{ method: "DELETE" },
		parseStaffAnswer,
		"The ban was not lifted"
	);
}
