// Adding an admin of the game servers. The save writes over an entry with the
// same Steam ID, so the list is read first: somebody who is on it already is
// found, never replaced. No markup.

import type {
	StaffAdmin,
	StaffAdminRequest,
	StaffAnswer,
} from "@renown/game-data";

import type { ChatResult } from "../chat/chat-api";

export type AddedAdmin =
	| { admin: StaffAdmin; status: "listed"; view: StaffAnswer }
	| { status: "added"; view: StaffAnswer }
	| { error: string; status: "refused" };

/** Adds `admin`, or finds their entry. A site admin stands in the list as an
 * owner without an entry of their own, and can still get one. */
export async function addStaffAdmin(
	admin: StaffAdminRequest,
	{
		read,
		save,
	}: {
		read: () => Promise<ChatResult<StaffAnswer>>;
		save: (admin: StaffAdminRequest) => Promise<ChatResult<StaffAnswer>>;
	}
): Promise<AddedAdmin> {
	const list = await read();
	if (!list.ok) {
		return { error: list.error, status: "refused" };
	}
	const listed = list.data.admins.find(
		(entry) => entry.source === "list" && entry.steamId === admin.steamId
	);
	if (listed) {
		return { admin: listed, status: "listed", view: list.data };
	}
	const saved = await save(admin);
	return saved.ok
		? { status: "added", view: saved.data }
		: { error: saved.error, status: "refused" };
}
